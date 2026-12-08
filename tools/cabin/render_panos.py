"""Render the seat panoramas from cabin.blend.

    blender -b tools/cabin/cabin.blend --python tools/cabin/render_panos.py -- [--test] [--only zone-position] [--samples N]

Cycles on the GPU when one is available (OptiX, then CUDA, else CPU), OpenImageDenoise,
AgX view transform. Renders 4096x2048 PNGs into tools/cabin/out/ and then
compresses each to WebP in frontend/public/cabin/{zone}-{position}.webp,
lowering the quality until the file fits ~600 KB.
"""

import pathlib
import sys
import time

import bpy

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "out"
PUBLIC = HERE.parent.parent / "frontend" / "public" / "cabin"
MAX_BYTES = 600 * 1024

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
test = "--test" in args
only = args[args.index("--only") + 1] if "--only" in args else None
samples = int(args[args.index("--samples") + 1]) if "--samples" in args else (48 if test else 384)


def use_gpu(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == backend]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == backend
            scene.cycles.device = "GPU"
            return backend
    scene.cycles.device = "CPU"
    return "CPU"


def setup(scene):
    scene.render.engine = "CYCLES"
    device = use_gpu(scene)
    c = scene.cycles
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.02 if test else 0.008
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.max_bounces = 8
    c.diffuse_bounces = 4
    c.glossy_bounces = 3
    c.transparent_max_bounces = 8
    c.sample_clamp_indirect = 8.0
    c.caustics_reflective = c.caustics_refractive = False
    scene.render.resolution_x = 1024 if test else 4096
    scene.render.resolution_y = 512 if test else 2048
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.3
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "8"
    return device


def to_webp(png: pathlib.Path, webp: pathlib.Path):
    """Compress with Blender's own WebP writer, stepping the quality down to fit."""
    img = bpy.data.images.load(str(png))
    s = bpy.context.scene.render.image_settings
    s.file_format = "WEBP"
    s.color_mode = "RGB"
    for quality in (82, 76, 70, 64, 58, 52, 46):
        s.quality = quality
        img.save_render(str(webp), scene=bpy.context.scene)
        if webp.stat().st_size <= MAX_BYTES:
            break
    bpy.data.images.remove(img)
    s.file_format = "PNG"
    return quality


def main():
    scene = bpy.context.scene
    device = setup(scene)
    OUT.mkdir(exist_ok=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    cams = sorted((o for o in scene.objects if o.type == "CAMERA"), key=lambda o: o.name)
    if only:
        cams = [o for o in cams if o.name == f"cam {only}"]
    print(f"Rendering {len(cams)} views on {device}, {samples} samples, {scene.render.resolution_x}x{scene.render.resolution_y}")
    total = time.time()
    for cam in cams:
        view = cam.name.removeprefix("cam ")
        scene.camera = cam
        png = OUT / (f"{view}-test.png" if test else f"{view}.png")
        scene.render.filepath = str(png)
        start = time.time()
        bpy.ops.render.render(write_still=True)
        took = time.time() - start
        if test:
            print(f"{view}: {took:.0f} s -> {png}")
            continue
        webp = PUBLIC / f"{view}.webp"
        q = to_webp(png, webp)
        print(f"{view}: {took:.0f} s, webp q{q} {webp.stat().st_size // 1024} KB")
    print(f"Total {time.time() - total:.0f} s")


main()
