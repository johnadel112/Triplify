"""Build a photoreal A320-style cabin in Blender and save it as cabin.blend.

    blender --background --factory-startup --python tools/cabin/build_cabin.py

Run fetch_assets.py first. Everything is procedural: no third-party models.

Axes: x across the cabin (+ right side when facing the nose), y along it
(+ towards the nose), z up from the cabin floor. Metres throughout.

Cabin: interior lining on a circle of radius 1.86 m centred 0.95 m above the
floor (3.7 m wide at shoulder height, 3.2 m at the floor), a curved ceiling
between the overhead bins, 0.5 m aisle. Business 2-2 at 96 cm pitch, then a
class divider, economy 3-3 at 76 cm pitch with one extra-legroom exit row
(overwing exits). Windows every 53 cm (they do not line up with the rows, as
on a real A320), each a rounded opening with a reveal, bezel, blind and pane.
"""

import math
import pathlib
import random

import bmesh
import bpy
from mathutils import Vector

HERE = pathlib.Path(__file__).resolve().parent
ASSETS = HERE / "assets"
random.seed(320)

# ——— dimensions ———
R_LINING = 1.86  # interior lining radius
Z_CENTRE = 0.95  # fuselage centre above the floor
R_SKIN = 2.02  # outer skin (closes the tube; only seen through gaps)
LINING_T = 0.035  # lining thickness = depth of the window reveal
AISLE = 0.50
WIN_PITCH = 0.533
WIN_W, WIN_H, WIN_Z = 0.235, 0.335, 1.03  # window opening and centre height
BIN_BOTTOM = 1.52
EYE = 1.15

BUSINESS = dict(rows=4, pitch=0.96, seat_w=0.56, arm=0.10, letters="AC|DF")
ECONOMY = dict(pitch=0.76, seat_w=0.42, arm=0.05, letters="ABC|DEF")
EXIT_PITCH = 1.02  # legroom in front of the exit row

# ——— helpers ———


def lining_x(z: float, inset: float = 0.0) -> float:
    """Half-width of the cabin lining at height z."""
    dz = z - Z_CENTRE
    return math.sqrt(max(R_LINING**2 - dz * dz, 0.0)) - inset


def link(obj, collection=None):
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def new_collection(name, parent=None):
    col = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(col)
    return col


def mesh_object(name, verts, faces, collection=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    if smooth:
        me.shade_smooth()
    return link(bpy.data.objects.new(name, me), collection)


def box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, segments=4, mat=None, collection=None, parent=None):
    """A box with rounded (bevelled) edges, smooth shaded."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link(bpy.data.objects.new(name, me), collection)
    obj.location = loc
    obj.rotation_euler = rot
    if parent:
        obj.parent = parent
    if bevel:
        b = obj.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = segments
        b.limit_method = "NONE"
        b.harden_normals = False
        me.shade_smooth()
        obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL").keep_sharp = True
    if mat:
        me.materials.append(mat)
    return obj


def cylinder(name, radius, depth, loc, rot=(0, 0, 0), mat=None, collection=None, parent=None, verts=24):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=radius, radius2=radius, depth=depth)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    obj = link(bpy.data.objects.new(name, me), collection)
    obj.location, obj.rotation_euler = loc, rot
    if parent:
        obj.parent = parent
    if mat:
        me.materials.append(mat)
    return obj


def sweep(name, profile, y0, y1, collection=None, mat=None, closed=False, smooth=True):
    """Extrude a cross-section [(x, z), …] along y from y0 to y1."""
    n = len(profile)
    verts = [(x, y0, z) for x, z in profile] + [(x, y1, z) for x, z in profile]
    faces = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
    if closed:
        faces.append((n - 1, 0, n, 2 * n - 1))
    obj = mesh_object(name, verts, faces, collection, smooth)
    if mat:
        obj.data.materials.append(mat)
    return obj


def bake(obj):
    """Apply every modifier (evaluated mesh replaces the original)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    old = obj.data
    obj.modifiers.clear()
    obj.data = me
    bpy.data.meshes.remove(old)
    return obj


def rounded_rect(w, h, r, n=10):
    """Points of a rounded rectangle centred on the origin, (u, v) pairs."""
    pts = []
    corners = [(w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)]
    for cx, cy, start in corners:
        for i in range(n + 1):
            a = math.radians(start + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


# ——— materials ———


def tex_path(role, kind):
    hits = sorted((ASSETS / role).glob(f"*_{kind}.jpg"))
    if not hits:
        raise SystemExit(f"Missing {role} {kind} map: run tools/cabin/fetch_assets.py first")
    return str(hits[0])


def principled(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, **extra):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    for key, value in extra.items():
        bsdf.inputs[key].default_value = value
    return mat


def pbr(name, role, tint=(1, 1, 1), tile=0.5, rough_mul=1.0, normal=1.0, sheen=0.0, coat=0.0):
    """A material from an ambientCG set, box-projected in object space."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes, links = nt.nodes, nt.links
    bsdf = nodes["Principled BSDF"]
    coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1 / tile, 1 / tile, 1 / tile)
    links.new(coord.outputs["Object"], mapping.inputs["Vector"])

    def image(kind, non_color):
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(tex_path(role, kind), check_existing=True)
        if non_color:
            node.image.colorspace_settings.name = "Non-Color"
        node.projection = "BOX"
        node.projection_blend = 0.3
        links.new(mapping.outputs["Vector"], node.inputs["Vector"])
        return node

    color = image("Color", False)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    links.new(color.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (*tint, 1)
    links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    rough = image("Roughness", True)
    mul = nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = rough_mul
    mul.use_clamp = True
    links.new(rough.outputs["Color"], mul.inputs[0])
    links.new(mul.outputs[0], bsdf.inputs["Roughness"])

    nmap = nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = normal
    links.new(image("NormalGL", True).outputs["Color"], nmap.inputs["Color"])
    links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Sheen Weight"].default_value = sheen
    bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def emissive(name, color, strength):
    return principled(name, color=(0, 0, 0), rough=1.0, **{"Emission Color": (*color, 1), "Emission Strength": strength})


def thin_glass():
    """Window pane: mostly transparent (shadow rays pass, so daylight comes in), a little glossy."""
    mat = bpy.data.materials.new("Window pane")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    clear.inputs["Color"].default_value = (0.93, 0.96, 1.0, 1)
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Roughness"].default_value = 0.03
    fres = nt.nodes.new("ShaderNodeFresnel")
    fres.inputs["IOR"].default_value = 1.5
    nt.links.new(fres.outputs[0], mix.inputs[0])
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(gloss.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return mat


def build_materials():
    warm_white = (0.93, 0.91, 0.87)
    return {
        "fabric": pbr("Seat fabric", "fabric", tint=(0.09, 0.17, 0.46), tile=0.22, rough_mul=1.0, normal=0.6, sheen=0.35),
        "fabric_dark": pbr("Seat pocket", "fabric", tint=(0.08, 0.10, 0.15), tile=0.2, normal=0.5, sheen=0.2),
        "leather": pbr("Business leather", "leather", tint=(0.55, 0.38, 0.28), tile=0.4, rough_mul=0.85, normal=0.7, coat=0.1),
        "cover": pbr("Headrest cover", "fabric", tint=(0.95, 0.94, 0.9), tile=0.15, normal=0.4, sheen=0.3),
        "plastic": pbr("Lining plastic", "plastic", tint=warm_white, tile=0.6, rough_mul=0.9, normal=0.25),
        "plastic_grey": pbr("Seat shell", "plastic", tint=(0.42, 0.42, 0.44), tile=0.5, rough_mul=0.8, normal=0.3),
        "plastic_dark": pbr("Armrest", "plastic", tint=(0.13, 0.13, 0.14), tile=0.4, rough_mul=0.7, normal=0.3),
        "carpet": pbr("Carpet", "carpet", tint=(0.62, 0.66, 0.78), tile=0.5, normal=1.0),
        "carpet_aisle": pbr("Aisle carpet", "carpet", tint=(0.55, 0.32, 0.25), tile=0.5, normal=1.0),
        "metal": principled("Seat frame", color=(0.62, 0.63, 0.65), rough=0.35, metal=1.0),
        "skin": principled("Outer skin", color=(0.05, 0.05, 0.05), rough=0.9),
        "shade": principled("Window blind", color=(0.9, 0.89, 0.86), rough=0.6),
        "pane": thin_glass(),
        "cove": emissive("Cove LED", (1.0, 0.80, 0.58), 9.0),
        "reading": emissive("Reading light", (1.0, 0.93, 0.8), 2.5),
        "sign": emissive("Exit sign", (0.15, 0.95, 0.35), 4.0),
        "curtain": pbr("Curtain", "fabric", tint=(0.12, 0.16, 0.27), tile=0.3, normal=0.8, sheen=0.4),
        "placard": principled("Exit placard", color=(0.75, 0.08, 0.06), rough=0.5),
    }


# ——— seats ———


def make_seat(name, m, width, leather=False):
    """One seat as a collection, centred on its cushion, facing +y."""
    col = bpy.data.collections.new(name)
    cover = m["leather"] if leather else m["fabric"]
    w = width
    deep = 0.52 if leather else 0.46
    box(f"{name} cushion", (w - 0.02, deep, 0.12), (0, 0.03, 0.43), bevel=0.045, segments=6, mat=cover, collection=col)
    # The backrest leans back about a pivot at the back of the cushion.
    pivot = bpy.data.objects.new(f"{name} pivot", None)
    col.objects.link(pivot)
    pivot.location = (0, -deep / 2 + 0.03, 0.46)
    pivot.rotation_euler = (0.30 if leather else 0.24, 0, 0)
    h = 0.74 if leather else 0.66
    box(f"{name} back", (w - 0.02, 0.10, h), (0, 0, h / 2), bevel=0.045, segments=6, mat=cover, collection=col, parent=pivot)
    box(f"{name} lumbar", (w - 0.08, 0.04, 0.22), (0, 0.05, 0.22), bevel=0.018, segments=4, mat=cover, collection=col, parent=pivot)
    box(f"{name} headrest", (w - 0.06, 0.12, 0.21), (0, 0.02, h - 0.06), bevel=0.04, segments=6, mat=cover, collection=col, parent=pivot)
    if not leather:
        box(f"{name} cover", (w - 0.13, 0.012, 0.17), (0, 0.085, h - 0.07), bevel=0.005, segments=3, mat=m["cover"], collection=col, parent=pivot)
    # Seat back: plastic shell, tray table and pocket, seen from the row behind.
    box(f"{name} shell", (w - 0.01, 0.035, h - 0.04), (0, -0.065, h / 2 - 0.01), bevel=0.02, segments=4, mat=m["plastic_grey"], collection=col, parent=pivot)
    box(f"{name} tray", (min(0.38, w - 0.08), 0.015, 0.25), (0, -0.088, h * 0.52), bevel=0.008, segments=3, mat=m["plastic_grey"], collection=col, parent=pivot)
    box(f"{name} latch", (0.05, 0.012, 0.018), (0, -0.095, h * 0.52 + 0.14), bevel=0.004, segments=2, mat=m["plastic_dark"], collection=col, parent=pivot)
    box(f"{name} pocket", (min(0.36, w - 0.1), 0.03, 0.16), (0, -0.09, h * 0.18), bevel=0.012, segments=3, mat=m["fabric_dark"], collection=col, parent=pivot)
    # Frame: two leg frames and two cross tubes.
    for sx in (-1, 1):
        box(f"{name} leg{sx}", (0.03, 0.36, 0.035), (sx * (w / 2 - 0.06), 0.02, 0.05), bevel=0.01, segments=3, mat=m["metal"], collection=col)
        box(f"{name} strut{sx}", (0.028, 0.03, 0.36), (sx * (w / 2 - 0.06), 0.12, 0.2), rot=(-0.35, 0, 0), bevel=0.01, segments=3, mat=m["metal"], collection=col)
    for y in (-0.12, 0.14):
        cylinder(f"{name} tube", 0.018, w, (0, y, 0.36), rot=(0, math.pi / 2, 0), mat=m["metal"], collection=col)
    return col


def make_armrest(name, m, wide=False):
    col = bpy.data.collections.new(name)
    t = 0.09 if wide else 0.05
    box(f"{name} rest", (t, 0.42, 0.055), (0, 0.0, 0.64), bevel=0.02, segments=5, mat=m["plastic_dark"], collection=col)
    box(f"{name} post", (0.03, 0.05, 0.2), (0, 0.16, 0.52), bevel=0.01, segments=3, mat=m["plastic_dark"], collection=col)
    if wide:
        box(f"{name} console", (t - 0.01, 0.3, 0.22), (0, -0.05, 0.5), bevel=0.02, segments=4, mat=m["leather"], collection=col)
    return col


def instance(col, loc, collection, name=None):
    obj = bpy.data.objects.new(name or col.name, None)
    obj.instance_type = "COLLECTION"
    obj.instance_collection = col
    obj.location = loc
    collection.objects.link(obj)
    return obj


def column_x(cfg):
    """x of each seat centre and of each armrest for a seating configuration."""
    seats, arms = {}, []
    blocks = cfg["letters"].split("|")
    step = cfg["seat_w"] + cfg["arm"]
    for side, block in zip((-1, 1), blocks):
        letters = block if side > 0 else block[::-1]  # count outwards from the aisle
        for i, letter in enumerate(letters):
            seats[letter] = side * (AISLE / 2 + cfg["arm"] + cfg["seat_w"] / 2 + i * step)
        for i in range(len(block) + 1):
            arms.append(side * (AISLE / 2 + cfg["arm"] / 2 + i * step))
    return seats, arms


# ——— build ———


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    m = build_materials()
    shell = new_collection("Shell")
    seating = new_collection("Seating")
    lights = new_collection("Lights")
    cams = new_collection("Cameras")
    library = bpy.data.collections.new("Seat library")  # not linked: instanced only

    # —— seat rows (y of each row's cushion centre) ——
    rows = []  # (row number, zone, y, pitch in front)
    y = 0.0
    number = 1
    for _ in range(BUSINESS["rows"]):
        rows.append((number, "business", y))
        y -= BUSINESS["pitch"]
        number += 1
    divider_y = y + BUSINESS["pitch"] - 0.62
    y = divider_y - 0.62
    number = 5
    for _ in range(6):
        rows.append((number, "economy", y))
        y -= ECONOMY["pitch"]
        number += 1
    y -= EXIT_PITCH - ECONOMY["pitch"]  # extra legroom in front of the exit row
    exit_row_y = y
    rows.append((number, "extra", y))
    exit_front_y = y + EXIT_PITCH * 0.55
    number += 1
    y -= ECONOMY["pitch"]
    for _ in range(9):
        rows.append((number, "economy", y))
        y -= ECONOMY["pitch"]
        number += 1
    front = 1.15
    back = y - 0.25

    biz_seat = make_seat("Business seat", m, BUSINESS["seat_w"], leather=True)
    eco_seat = make_seat("Economy seat", m, ECONOMY["seat_w"])
    biz_arm = make_armrest("Business armrest", m, wide=True)
    eco_arm = make_armrest("Economy armrest", m)
    for col in (biz_seat, eco_seat, biz_arm, eco_arm):
        library.children.link(col)

    seat_positions = {}
    for number, zone, ry in rows:
        cfg = BUSINESS if zone == "business" else ECONOMY
        seats, arms = column_x(cfg)
        for letter, x in seats.items():
            instance(biz_seat if zone == "business" else eco_seat, (x, ry, 0), seating, f"Seat {number}{letter}")
            seat_positions[f"{number}{letter}"] = (x, ry)
        for x in arms:
            instance(biz_arm if zone == "business" else eco_arm, (x, ry, 0), seating)

    length = front - back
    mid = (front + back) / 2

    # —— floor ——
    fw = lining_x(0.0) + 0.05
    sweep("Floor", [(-fw, 0.0), (fw, 0.0)], back, front, shell, m["carpet"], smooth=False)
    sweep("Aisle runner", [(-AISLE / 2 - 0.02, 0.004), (AISLE / 2 + 0.02, 0.004)], back, front, shell, m["carpet_aisle"], smooth=False)

    # —— sidewalls: lower dado as one sweep, window belt as repeated segments ——
    belt_lo, belt_hi = WIN_Z - 0.38, BIN_BOTTOM + 0.02
    for side in (-1, 1):
        prof = [(side * lining_x(z), z) for z in [i * belt_lo / 10 for i in range(11)]]
        if side > 0:
            prof.reverse()
        wall = sweep(f"Dado {side}", prof, back, front, shell, m["plastic"])
        sol = wall.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness, sol.offset = LINING_T, -1 if side > 0 else 1

    window_ys = []
    wy = front - 0.55
    while wy > back + 0.35:
        window_ys.append(wy)
        wy -= WIN_PITCH
    for side in (-1, 1):
        seg = window_segment(side, m, belt_lo, belt_hi)
        skin = skin_segment(side, m)
        for i, wy in enumerate(window_ys):
            for proto in (seg, skin):
                obj = proto.copy()
                obj.location.y = wy
                shell.objects.link(obj)
            window_fittings(side, wy, m, shell, exit_hatch=abs(wy - exit_front_y) < WIN_PITCH / 2)
        bpy.data.objects.remove(seg)
        bpy.data.objects.remove(skin)

    # Skin below the floor and above the bins, and end walls, so no daylight leaks in.
    ring = [(R_SKIN * math.cos(a), Z_CENTRE + R_SKIN * math.sin(a)) for a in [math.radians(i * 7.5) for i in range(49)]]
    tube = sweep("Skin ring", ring, back - 0.05, front + 0.05, shell, m["skin"])
    tube.modifiers.new("Solidify", "SOLIDIFY").thickness = 0.02
    # The window belt of the ring is cut away (the window segments' skin covers it).
    cut_ring(tube)
    for yy, name in ((front, "Front bulkhead"), (back, "Rear bulkhead")):
        bulk = box(name, (2 * R_LINING, 0.08, 2.4), (0, yy, 1.2), bevel=0.01, segments=2, mat=m["plastic"], collection=shell)
        box(f"{name} kick", (2 * R_LINING - 0.4, 0.01, 0.22), (0, yy + (-0.045 if yy == front else 0.045), 0.11), mat=m["plastic_dark"], collection=shell)
    # Curtain in the aisle at the front, and the EXIT sign above it.
    box("Front curtain", (AISLE + 0.15, 0.03, 1.95), (0, front - 0.06, 0.98), bevel=0.01, mat=m["curtain"], collection=shell)
    exit_sign((0, front - 0.06, 2.05), (0, 0, 0), m, shell)

    # —— class divider between business and economy ——
    for side in (-1, 1):
        x0 = AISLE / 2 + 0.05
        x1 = lining_x(1.0) - 0.05
        box(f"Divider {side}", (x1 - x0, 0.06, 1.25), (side * (x0 + x1) / 2, divider_y, 0.625), bevel=0.015, segments=3, mat=m["plastic"], collection=shell)
    box("Divider curtain", (AISLE + 0.1, 0.02, 1.7), (0, divider_y, 0.85), bevel=0.008, mat=m["curtain"], collection=shell)

    # —— overhead bins, service units, cove lights, ceiling ——
    for side in (-1, 1):
        bins(side, back, front, m, shell, lights)
        for number, zone, ry in rows:
            service_unit(side, ry, m, shell, lit=(number in (2, 11, 15) and side < 0))
    ceiling(back, front, m, shell)
    exit_sign((0, exit_row_y + 0.45, 2.18), (0, 0, math.pi), m, shell)

    # —— lighting ——
    world(scene)
    for side in (-1, 1):
        portal = bpy.data.lights.new(f"Window portal {side}", "AREA")
        portal.shape = "RECTANGLE"
        portal.size, portal.size_y = length, 0.6
        portal.cycles.is_portal = True
        obj = link(bpy.data.objects.new(portal.name, portal), lights)
        obj.location = (side * (R_SKIN + 0.05), mid, WIN_Z)
        obj.rotation_euler = (0, -side * math.pi / 2, math.pi / 2)
    # Soft fill from the ceiling panels (the cabin's general lighting).
    fill = bpy.data.lights.new("Ceiling fill", "AREA")
    fill.shape = "RECTANGLE"
    fill.size, fill.size_y = 0.9, length - 0.5
    fill.energy = 30.0 * length
    fill.color = (1.0, 0.88, 0.74)
    obj = link(bpy.data.objects.new("Ceiling fill", fill), lights)
    obj.location = (0, mid, 2.12)
    obj.visible_camera = False
    for side in (-1, 1):
        # Cove: LEDs on top of the bins wash the curved ceiling.
        cove = bpy.data.lights.new(f"Cove wash {side}", "AREA")
        cove.shape, cove.size, cove.size_y = "RECTANGLE", 0.06, length - 0.5
        cove.energy, cove.color = 22.0 * length, (1.0, 0.82, 0.62)
        obj = link(bpy.data.objects.new(cove.name, cove), lights)
        obj.location = (side * (lining_x(BIN_BOTTOM) - 0.45), mid, BIN_BOTTOM + 0.58)
        obj.rotation_euler = (0, side * 2.62, 0)  # facing up and in, towards the ceiling centre
        obj.visible_camera = False
        # Sidewall wash: hidden strip under the bin lip lights the window belt.
        wash = bpy.data.lights.new(f"Sidewall wash {side}", "AREA")
        wash.shape, wash.size, wash.size_y = "RECTANGLE", 0.05, length - 0.5
        wash.energy, wash.color = 12.0 * length, (1.0, 0.9, 0.78)
        obj = link(bpy.data.objects.new(wash.name, wash), lights)
        obj.location = (side * (lining_x(BIN_BOTTOM) - 0.66), mid, BIN_BOTTOM - 0.05)
        obj.rotation_euler = (0, -side * 0.52, 0)  # facing down and out at the wall
        obj.visible_camera = False

    # —— cameras: seated eye height, facing the window (left side seats) ——
    views = {
        "business": {"window": "2A", "aisle": "2C"},
        "extra": {"window": f"{rows_by_zone(rows, 'extra')}A", "middle": f"{rows_by_zone(rows, 'extra')}B", "aisle": f"{rows_by_zone(rows, 'extra')}C"},
        "standard": {"window": "15A", "middle": "15B", "aisle": "15C"},
    }
    for zone, positions in views.items():
        for position, seat in positions.items():
            x, sy = seat_positions[seat]
            cam = bpy.data.cameras.new(f"cam {zone}-{position}")
            cam.type = "PANO"
            cam.panorama_type = "EQUIRECTANGULAR"
            cam.clip_start = 0.02
            obj = link(bpy.data.objects.new(f"cam {zone}-{position}", cam), cams)
            obj.location = (x, sy + 0.04, EYE)
            obj.rotation_euler = (math.pi / 2, 0, math.pi / 2)  # looking at -x: the left windows
            obj["seat"] = seat
    scene.camera = cams.objects[0]

    out = HERE / "cabin.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True)
    print(f"Saved {out} — {len(rows)} rows, {len(window_ys)} windows a side, cabin {length:.2f} m")


def rows_by_zone(rows, zone):
    return next(n for n, z, _ in rows if z == zone)


def window_segment(side, m, z0, z1):
    """One window pitch of the lining, with the opening cut through it."""
    zs = [z0 + (z1 - z0) * i / 16 for i in range(17)]
    prof = [(side * lining_x(z), z) for z in zs]
    if side > 0:
        prof.reverse()
    seg = sweep(f"Window panel {side}", prof, -WIN_PITCH / 2, WIN_PITCH / 2, None, m["plastic"])
    sol = seg.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness, sol.offset = LINING_T, -1 if side > 0 else 1
    sol.use_even_offset = True
    bake(seg)
    outward(seg)
    cutter = window_cutter(side, 0.0, 1.2)
    boolean = seg.modifiers.new("Window", "BOOLEAN")
    boolean.operation, boolean.object, boolean.solver = "DIFFERENCE", cutter, "EXACT"
    bake(seg)
    bpy.data.objects.remove(cutter)
    bev = seg.modifiers.new("Soft edges", "BEVEL")
    bev.width, bev.segments, bev.limit_method, bev.angle_limit = 0.006, 3, "ANGLE", math.radians(40)
    bake(seg)
    seg.data.shade_smooth()
    return seg


def window_cutter(side, y, depth, w=WIN_W, h=WIN_H):
    """A rounded-rectangle prism through the lining at a window."""
    pts = rounded_rect(w, h, 0.095)
    xin = side * (lining_x(WIN_Z) - 0.3)
    xout = side * (lining_x(WIN_Z) + depth)
    verts = [(xin, y + u, WIN_Z + v) for u, v in pts] + [(xout, y + u, WIN_Z + v) for u, v in pts]
    n = len(pts)
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    obj = mesh_object("cutter", verts, faces)
    outward(obj)
    return obj


def outward(obj):
    """Make a closed mesh's normals point outwards (mirrored builds flip them)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()


def skin_segment(side, m):
    """The outer skin over the window belt for one window pitch, with its hole."""
    angles = [math.radians(a) for a in range(-25, 31, 3)]
    prof = [(side * R_SKIN * math.cos(a), Z_CENTRE + R_SKIN * math.sin(a)) for a in angles]
    seg = sweep(f"Skin {side}", prof, -WIN_PITCH / 2, WIN_PITCH / 2, None, m["skin"])
    seg.modifiers.new("Solidify", "SOLIDIFY").thickness = 0.02
    bake(seg)
    outward(seg)
    cutter = window_cutter(side, 0.0, 0.6, WIN_W + 0.02, WIN_H + 0.02)
    boolean = seg.modifiers.new("Window", "BOOLEAN")
    boolean.operation, boolean.object, boolean.solver = "DIFFERENCE", cutter, "EXACT"
    bake(seg)
    bpy.data.objects.remove(cutter)
    return seg


def cut_ring(tube):
    """Remove the skin ring's window-belt band on both sides (segments cover it)."""
    bake(tube)
    bm = bmesh.new()
    bm.from_mesh(tube.data)
    lo, hi = Z_CENTRE + R_SKIN * math.sin(math.radians(-25)), Z_CENTRE + R_SKIN * math.sin(math.radians(29))
    doomed = [f for f in bm.faces if lo + 0.01 < f.calc_center_median().z < hi - 0.01 and abs(f.calc_center_median().x) > 1.0]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bm.to_mesh(tube.data)
    bm.free()


def window_fittings(side, wy, m, col, exit_hatch=False):
    """Bezel, blind and pane for one window (and the exit hatch outline)."""
    xw = side * lining_x(WIN_Z)
    # Bezel: a raised rounded ring on the cabin side.
    outer = rounded_rect(WIN_W + 0.09, WIN_H + 0.1, 0.13)
    inner = rounded_rect(WIN_W + 0.002, WIN_H + 0.002, 0.095)
    n = len(outer)
    x0 = xw - side * 0.004
    verts = [(x0, wy + u, WIN_Z + v) for u, v in outer] + [(x0, wy + u, WIN_Z + v) for u, v in inner]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    bezel = mesh_object("Bezel", verts, faces, col)
    if side > 0:
        bezel.data.flip_normals()
    s = bezel.modifiers.new("Solidify", "SOLIDIFY")
    s.thickness, s.offset = 0.012, 1
    b = bezel.modifiers.new("Bevel", "BEVEL")
    b.width, b.segments = 0.004, 3
    bezel.data.shade_smooth()
    bezel.data.materials.append(m["plastic"])
    # Blind: drawn to a random height (most up, a few part way, one or two down).
    drop = random.choice([0.0, 0.0, 0.0, 0.0, 0.06, 0.12, 0.2, WIN_H])
    if drop > 0.005:
        blind = box("Blind", (0.004, WIN_W - 0.01, drop), (xw + side * 0.02, wy, WIN_Z + WIN_H / 2 - drop / 2), mat=m["shade"], collection=col)
    lip = box("Blind lip", (0.01, WIN_W - 0.02, 0.012), (xw + side * 0.018, wy, WIN_Z + WIN_H / 2 - max(drop, 0.006)), bevel=0.003, segments=2, mat=m["plastic_dark"], collection=col)
    pane = box("Pane", (0.003, WIN_W + 0.01, WIN_H + 0.01), (xw + side * (LINING_T + 0.03), wy, WIN_Z), mat=m["pane"], collection=col)
    pane.visible_shadow = False
    if exit_hatch:
        # Overwing exit: a groove outlining the hatch, and the red handle placard.
        for dz, hh, ww in ((0.43, 0.012, 0.52), (-0.5, 0.012, 0.52)):
            box("Hatch groove", (0.006, ww, hh), (xw - side * 0.006, wy, WIN_Z + dz), mat=m["plastic_dark"], collection=col)
        for dy in (-0.26, 0.26):
            box("Hatch groove", (0.006, 0.012, 0.93), (xw - side * 0.006, wy + dy, WIN_Z - 0.035), mat=m["plastic_dark"], collection=col)
        box("Hatch handle", (0.03, 0.16, 0.05), (xw - side * 0.02, wy, WIN_Z + 0.32), bevel=0.01, segments=3, mat=m["placard"], collection=col)


def bins(side, back, front, m, col, lights):
    """Overhead bins as doors 1.52 m long with small gaps, a latch on each."""
    X = lambda d: side * (lining_x(BIN_BOTTOM) - d)
    prof = []
    # Bin floor from the wall to the front, the door bulging up, the top back to the wall.
    prof += [(X(0.0), BIN_BOTTOM), (X(0.62), BIN_BOTTOM)]
    for i in range(1, 13):
        t = i / 12
        a = math.pi * (0.5 - t) * 0.9
        prof.append((X(0.62 + 0.07 * math.cos(a) - 0.07 + 0.05 * math.sin(math.pi * t)), BIN_BOTTOM + 0.47 * t))
    prof += [(X(0.45), BIN_BOTTOM + 0.53), (X(0.2), BIN_BOTTOM + 0.56), (X(0.0), BIN_BOTTOM + 0.5)]
    if side > 0:
        prof.reverse()
    door = 1.52
    yy = front - 0.1
    while yy - door > back + 0.05:
        piece = sweep("Bin door", prof, yy - door + 0.004, yy - 0.004, col, m["plastic"], closed=True)
        bev = piece.modifiers.new("Bevel", "BEVEL")
        bev.width, bev.segments, bev.limit_method, bev.angle_limit = 0.008, 3, "ANGLE", math.radians(35)
        box("Bin latch", (0.02, 0.16, 0.035), (X(0.6), yy - door / 2, BIN_BOTTOM + 0.43), bevel=0.008, segments=3, mat=m["plastic_dark"], collection=col)
        yy -= door
    # Cove light on top of the bins, washing the ceiling.
    box(f"Cove LED {side}", (0.03, front - back - 0.4, 0.01), (X(0.42), (front + back) / 2, BIN_BOTTOM + 0.57), mat=m["cove"], collection=lights)


def service_unit(side, ry, m, col, lit):
    """Passenger service unit under the bins: panel, three reading lights, gaspers."""
    x0 = side * (lining_x(BIN_BOTTOM) - 0.36)
    box("PSU", (0.5, 0.46, 0.018), (x0, ry + 0.25, BIN_BOTTOM - 0.012), bevel=0.004, segments=2, mat=m["plastic"], collection=col)
    for i, dx in enumerate((-0.15, 0.0, 0.15)):
        cylinder("Reading light", 0.022, 0.008, (x0 + side * dx, ry + 0.18, BIN_BOTTOM - 0.024), mat=m["reading"] if lit and i == 1 else m["plastic_dark"], collection=col)
        cylinder("Gasper", 0.014, 0.02, (x0 + side * dx, ry + 0.3, BIN_BOTTOM - 0.03), mat=m["metal"], collection=col, verts=16)


def ceiling(back, front, m, col):
    """Curved centre ceiling between the bin tops."""
    x_edge = lining_x(BIN_BOTTOM) - 0.4
    z_edge, z_top = BIN_BOTTOM + 0.56, 2.28
    rise = z_top - z_edge
    radius = (x_edge**2 + rise**2) / (2 * rise)
    cz = z_top - radius
    half = math.asin(x_edge / radius)
    prof = [(radius * math.sin(a), cz + radius * math.cos(a)) for a in [-half + 2 * half * i / 32 for i in range(33)]]
    ceil = sweep("Ceiling", prof, back, front, col, m["plastic"])
    ceil.modifiers.new("Solidify", "SOLIDIFY").thickness = 0.02


def exit_sign(loc, rot, m, col):
    sign = box("Exit sign box", (0.34, 0.06, 0.12), loc, rot, bevel=0.01, segments=2, mat=m["plastic_dark"], collection=col)
    curve = bpy.data.curves.new("EXIT", "FONT")
    curve.body = "EXIT"
    curve.size = 0.075
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    curve.extrude = 0.002
    text = link(bpy.data.objects.new("EXIT", curve), col)
    text.data.materials.append(m["sign"])
    face = -1 if rot[2] == 0 else 1
    text.location = (loc[0], loc[1] + face * 0.032, loc[2])
    text.rotation_euler = (math.pi / 2, 0, rot[2])
    return sign


def world(scene):
    w = bpy.data.worlds.new("Sky")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(next(ASSETS.glob("*.hdr"))))
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0, 0, math.radians(200))  # sun towards the left windows
    coord = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], env.inputs["Vector"])
    bg = nt.nodes["Background"]
    bg.inputs["Strength"].default_value = 1.4
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])


if __name__ == "__main__":
    build()
