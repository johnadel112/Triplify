"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, Sky, Stars } from "@react-three/drei";
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Bloom, EffectComposer, N8AO, SMAA, Vignette } from "@react-three/postprocessing";
import { seatPosition, seatSide, type CabinLayout, type Seat } from "@/lib/seats/types";

/**
 * FLT-28 bonus: a modelled airliner cabin, built from the flight's own seat map.
 *
 * Inside: sidewalls that lean in towards the bins, each window a real cut-out
 * (recessed reveal, bezel, half-drawn blind, tinted pane); curved overhead
 * bins with door seams and passenger service units (reading lights are on
 * over a selected seat); an arched ceiling with warm cove lighting; patterned
 * carpet with aisle floor lights; a bulkhead with a curtain and EXIT sign.
 * Seats have a sculpted backrest, cushion, headrest cover, armrests, legs and
 * a seat-back screen and tray table, coloured by availability.
 *
 * Light: the sun is a shadow-casting light outside the fuselage, so it only
 * enters through the window openings and lays patches of sunlight across the
 * seats and aisle. Outside: sky, sun disc, cloud layer, and a swept wing with
 * a winglet and an engine on each side, seen from the rows near the wing.
 *
 * Repeated parts are instanced (one draw call per part). The nose points
 * along -z; the aircraft's right side (seat F) is +x. Units are metres.
 */

const SEAT_W = 0.5;
const AISLE_W = 0.55;
const PITCH = 0.82;
const EYE = 1.15;
const WINDOW_Y = 1.18;
const FLY_SECONDS = 1.2;

/* Sidewall: a vertical lower wall to SILL, then window panels leaning in. */
const SILL = 0.85;
const PANEL_H = 0.78;
const TILT = 0.1; // radians the window panels lean inwards
const HOLE_Y = WINDOW_Y - SILL; // window centre above the sill, along the panel
const HOLE_W = 0.25;
const HOLE_H = 0.36;
const REVEAL = 0.11; // depth of the window opening

export interface SunView {
  /** Sun direction relative to the nose in degrees: negative = left, positive = right. */
  relative: number;
  /** Sun altitude above the horizon in degrees. */
  altitude: number;
}

type V3 = [number, number, number];

function columnX(layout: CabinLayout) {
  const xs: number[] = [];
  let x = 0;
  layout.columns.forEach((_, i) => {
    xs.push(x);
    x += SEAT_W + (layout.aisleAfter.includes(i) ? AISLE_W : 0);
  });
  const width = xs[xs.length - 1] ?? 0;
  return xs.map((v) => v - width / 2);
}

const halfWidthOf = (xs: number[]) => (xs[xs.length - 1] ?? 0) + SEAT_W / 2 + 0.2;

/** Row 1 sits at the front (z = 0); later rows go aft, towards +z. */
const rowZ = (index: number) => index * PITCH;
/** Window panels are centred a little ahead of their row's seat. */
const slotZ = (index: number) => rowZ(index) - 0.1;

function cabinBounds(layout: CabinLayout) {
  const front = -1.0;
  const back = rowZ(layout.rows.length - 1) + 2.0;
  return { front, back, length: back - front, mid: (front + back) / 2 };
}

function sunDirection(sun: SunView) {
  const r = THREE.MathUtils.degToRad(sun.relative);
  const a = THREE.MathUtils.degToRad(sun.altitude);
  return new THREE.Vector3(Math.sin(r) * Math.cos(a), Math.sin(a), -Math.cos(r) * Math.cos(a)).normalize();
}

/** Warm and dim near the horizon, white and bright when high, faint blue at night. */
function sunLight(altitude: number) {
  if (altitude < -6) return { color: new THREE.Color("#5a6b9a"), intensity: 0.15, ambient: 0.25 };
  if (altitude < 2) return { color: new THREE.Color("#ff8a4c"), intensity: 0.9, ambient: 0.35 };
  if (altitude < 12) return { color: new THREE.Color("#ffc27a"), intensity: 1.4, ambient: 0.45 };
  return { color: new THREE.Color("#fff4e2"), intensity: 1.8, ambient: 0.55 };
}

/* ——— geometry helpers ——— */

function m4(p: V3, r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    new THREE.Vector3(...s),
  );
}

/**
 * Smooth shading across curves (seat profiles, bins, window reveals) while
 * keeping hard edges hard: without it extrusions look faceted, like a toy.
 */
function smooth(geometry: THREE.BufferGeometry, crease = 0.55) {
  return toCreasedNormals(geometry, crease);
}

/** A rounded rectangle centred on (cx, cy), drawn into a shape or a hole path. */
function rrect<T extends THREE.Path>(path: T, w: number, h: number, r: number, cx = 0, cy = 0): T {
  const rr = Math.min(r, w / 2, h / 2);
  const x = cx - w / 2;
  const y = cy - h / 2;
  if (rr <= 0) {
    path.moveTo(x, y);
    path.lineTo(x + w, y);
    path.lineTo(x + w, y + h);
    path.lineTo(x, y + h);
    path.lineTo(x, y);
    return path;
  }
  path.moveTo(x + rr, y);
  path.lineTo(x + w - rr, y);
  path.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
  path.lineTo(x + w, y + h - rr);
  path.absarc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
  path.lineTo(x + rr, y + h);
  path.absarc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + rr);
  path.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  return path;
}

/** A box with softly rounded edges and corners, centred on the origin. */
function roundedBox(w: number, h: number, d: number, r: number) {
  const b = Math.min(r * 0.5, d / 2 - 0.0005);
  const shape = rrect(new THREE.Shape(), w - 2 * b, h - 2 * b, r * 0.6);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(d - 2 * b, 0.001),
    bevelEnabled: true,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geometry.center();
  return smooth(geometry);
}

/** The backrest's side profile (depth z, height y), extruded across the seat. */
function backrestGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0.17, 0.44);
  s.quadraticCurveTo(0.13, 0.7, 0.19, 0.98); // lumbar curve
  s.quadraticCurveTo(0.2, 1.1, 0.25, 1.15); // into the headrest
  s.quadraticCurveTo(0.3, 1.16, 0.315, 1.1);
  s.lineTo(0.3, 0.5);
  s.quadraticCurveTo(0.295, 0.44, 0.25, 0.44);
  s.lineTo(0.17, 0.44);
  const width = SEAT_W - 0.14;
  const geometry = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 4,
    curveSegments: 10,
  });
  geometry.rotateY(-Math.PI / 2); // profile depth -> z, extrusion -> -x
  geometry.translate(width / 2, 0, 0);
  return smooth(geometry);
}

/**
 * A window panel of the sidewall for one side (+1 right, -1 left), with or
 * without its window opening. Its inner face is at x = 0 and it is
 * PANEL_H tall from y = 0; it extrudes outwards, giving the window its reveal.
 */
function panelGeometry(side: 1 | -1, hole: boolean) {
  const shape = rrect(new THREE.Shape(), PITCH, PANEL_H, 0, 0, PANEL_H / 2);
  if (hole) shape.holes.push(rrect(new THREE.Path(), HOLE_W, HOLE_H, 0.11, 0, HOLE_Y));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: REVEAL,
    bevelEnabled: true,
    bevelSize: 0.014,
    bevelThickness: 0.014,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geometry.rotateY((side * Math.PI) / 2); // extrusion points outwards
  return smooth(geometry);
}

/** The raised bezel around a window, on the cabin side of the panel. */
function bezelGeometry(side: 1 | -1) {
  const shape = rrect(new THREE.Shape(), HOLE_W + 0.09, HOLE_H + 0.1, 0.15, 0, HOLE_Y);
  shape.holes.push(rrect(new THREE.Path(), HOLE_W, HOLE_H, 0.11, 0, HOLE_Y));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geometry.rotateY((side * Math.PI) / 2);
  geometry.translate(-side * 0.02, 0, 0);
  return smooth(geometry);
}

/** An overhead bin run for one side: a curved door profile along the cabin. */
function binGeometry(side: 1 | -1, halfWidth: number, length: number) {
  const X = (v: number) => side * (halfWidth - v);
  const s = new THREE.Shape();
  s.moveTo(X(0.05), 1.6);
  s.lineTo(X(0.6), 1.6);
  s.quadraticCurveTo(X(0.7), 1.78, X(0.62), 1.99);
  s.quadraticCurveTo(X(0.5), 2.12, X(0.3), 2.12);
  s.lineTo(X(0.02), 2.06);
  s.lineTo(X(0.05), 1.6);
  return smooth(
    new THREE.ExtrudeGeometry(s, {
      depth: length,
      bevelEnabled: true,
      bevelSize: 0.01,
      bevelThickness: 0.01,
      bevelSegments: 2,
      curveSegments: 20,
    }),
  );
}

/** The arched ceiling between the bins. */
function ceilingGeometry(halfWidth: number, length: number) {
  const chord = halfWidth - 0.32;
  const rise = 0.22;
  const radius = (chord * chord + rise * rise) / (2 * rise);
  const half = Math.asin(chord / radius);
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 64, 1, true, Math.PI - half, 2 * half);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 2.33 - radius, 0);
  return geometry;
}

function wingGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(15, 7.2); // swept leading edge
  s.lineTo(15, 8.7);
  s.lineTo(0, 5.4);
  s.lineTo(0, 0);
  const geometry = new THREE.ExtrudeGeometry(s, {
    depth: 0.3,
    bevelEnabled: true,
    bevelSize: 0.12,
    bevelThickness: 0.1,
    bevelSegments: 4,
  });
  geometry.rotateX(Math.PI / 2); // chord -> +z (aft), thickness -> -y
  return smooth(geometry, 0.7);
}

function wingletGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(1.5, 0);
  s.lineTo(1.75, 1.9);
  s.lineTo(1.15, 1.9);
  s.lineTo(0, 0);
  const geometry = new THREE.ExtrudeGeometry(s, {
    depth: 0.08,
    bevelEnabled: true,
    bevelSize: 0.04,
    bevelThickness: 0.03,
    bevelSegments: 3,
  });
  geometry.rotateY(-Math.PI / 2);
  return smooth(geometry, 0.7);
}

function nacelleGeometry() {
  const points = [
    [0.78, 0.6],
    [0.8, 0.12],
    [0.87, 0.0],
    [0.96, 0.05],
    [1.03, 0.4],
    [1.06, 1.0],
    [1.01, 2.0],
    [0.84, 2.9],
    [0.7, 3.25],
    [0.62, 3.3],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geometry = new THREE.LatheGeometry(points, 48);
  geometry.rotateX(Math.PI / 2); // axis -> +z (aft)
  return geometry;
}

/* ——— textures, drawn once on a canvas ——— */

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void, repeat = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

/** A woven upholstery grain, near white, tinted by each seat's colour. */
const fabricTexture = () =>
  canvasTexture(
    128,
    (ctx, size) => {
      const rand = seeded(11);
      const image = ctx.createImageData(size, size);
      for (let y = 0; y < size; y += 1)
        for (let x = 0; x < size; x += 1) {
          const weave = (x + y) % 4 < 2 ? 14 : 0;
          const v = 214 + weave + rand() * 26;
          const i = (y * size + x) * 4;
          image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.min(255, v);
          image.data[i + 3] = 255;
        }
      ctx.putImageData(image, 0, 0);
    },
    9,
  );

/** Airline carpet: speckle and a small repeating diamond, tinted per area. */
const carpetTexture = () =>
  canvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = "#d8d8d8";
      ctx.fillRect(0, 0, size, size);
      const rand = seeded(5);
      for (let i = 0; i < 9000; i += 1) {
        const v = 170 + Math.floor(rand() * 85);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
      }
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2;
      const step = size / 4;
      for (let y = 0; y < 4; y += 1)
        for (let x = 0; x < 4; x += 1) {
          const cx = x * step + step / 2;
          const cy = y * step + step / 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 9);
          ctx.lineTo(cx + 9, cy);
          ctx.lineTo(cx, cy + 9);
          ctx.lineTo(cx - 9, cy);
          ctx.closePath();
          ctx.stroke();
        }
    },
    1,
  );

function exitTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 205; // the sign's own proportions (0.30 × 0.12 m)
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#13994f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f4fff7";
  ctx.font = "bold 150px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EXIT", canvas.width / 2, canvas.height / 2 + 8, canvas.width - 40);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Folds in the galley curtain. */
const curtainTexture = () =>
  canvasTexture(256, (ctx, size) => {
    const g = ctx.createLinearGradient(0, 0, size, 0);
    for (let i = 0; i <= 8; i += 1) g.addColorStop(i / 8, i % 2 ? "#ffffff" : "#9a9a9a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });

function cloudTexture() {
  return canvasTexture(
    256,
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const rand = seeded(7);
      for (let i = 0; i < 70; i += 1) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 14 + rand() * 38;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(255,255,255,0.55)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    6,
  );
}

/* ——— instancing ——— */

/** Many copies of one part in a single draw call, optionally coloured per copy. */
function Parts({
  geometry,
  material,
  matrices,
  colors,
  shadow = true,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
  colors?: THREE.Color[];
  shadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    if (colors) {
      colors.forEach((c, i) => mesh.setColorAt(i, c));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
  }, [matrices, colors]);
  if (!matrices.length) return null;
  return (
    <instancedMesh
      key={`${matrices.length}-${colors ? "c" : "n"}`}
      ref={ref}
      args={[geometry, material, matrices.length]}
      castShadow={shadow}
      receiveShadow
    />
  );
}

/* ——— outside ——— */

function Clouds({ sun }: { sun: SunView }) {
  const texture = useMemo(() => cloudTexture(), []);
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    // Slow drift of the cloud layer under the aircraft.
    const material = ref.current?.material as THREE.MeshBasicMaterial | undefined;
    if (material?.map) material.map.offset.y += delta * 0.01;
  });
  if (!texture) return null;
  const light = sunLight(sun.altitude);
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, -14, -20]}>
      <planeGeometry args={[500, 500]} />
      <meshBasicMaterial map={texture} transparent opacity={sun.altitude < -6 ? 0.08 : 0.6} color={light.color} depthWrite={false} />
    </mesh>
  );
}

function Outside({ sun }: { sun: SunView }) {
  const dir = sunDirection(sun);
  const position = dir.clone().multiplyScalar(100);
  return (
    <>
      <color attach="background" args={[sun.altitude < -6 ? "#0b1020" : "#20283a"]} />
      {sun.altitude > -8 && (
        <Sky distance={4500} sunPosition={[position.x, position.y, position.z]} turbidity={6} rayleigh={sun.altitude < 8 ? 3 : 1.2} mieCoefficient={0.006} mieDirectionalG={0.85} />
      )}
      {sun.altitude < -2 && <Stars radius={120} depth={30} count={1500} factor={3} fade />}
      {sun.altitude > -1 && (
        <mesh position={dir.clone().multiplyScalar(90)}>
          <sphereGeometry args={[2.2, 24, 24]} />
          <meshBasicMaterial color={sun.altitude < 8 ? "#ffb066" : "#fff6dc"} toneMapped={false} />
        </mesh>
      )}
      <Clouds sun={sun} />
    </>
  );
}

/** One wing with its engine, built for the right side; the left is its mirror. */
function Wing() {
  const parts = useMemo(
    () => ({
      wing: wingGeometry(),
      winglet: wingletGeometry(),
      nacelle: nacelleGeometry(),
      skin: new THREE.MeshStandardMaterial({ color: "#cfd3d8", metalness: 0.45, roughness: 0.42, side: THREE.DoubleSide }),
      paint: new THREE.MeshStandardMaterial({ color: "#eceef1", metalness: 0.2, roughness: 0.32, side: THREE.DoubleSide }),
      lip: new THREE.MeshStandardMaterial({ color: "#c7cbd1", metalness: 0.9, roughness: 0.22 }),
      fan: new THREE.MeshStandardMaterial({ color: "#1b1c20", metalness: 0.7, roughness: 0.4 }),
      tail: new THREE.MeshStandardMaterial({ color: "#d9a273", metalness: 0.3, roughness: 0.4, side: THREE.DoubleSide }),
    }),
    [],
  );
  const engineAt: V3 = [5.2, -1.3, 0.6];
  return (
    <group rotation={[0, 0, 0.09]}>
      <mesh geometry={parts.wing} material={parts.skin} castShadow receiveShadow />
      {/* Winglet, in the airline's amber. */}
      <mesh geometry={parts.winglet} material={parts.tail} position={[15.05, -0.1, 7.25]} />
      {/* Pylon and engine under the wing. */}
      <mesh position={[5.2, -0.6, 2.1]} material={parts.paint}>
        <boxGeometry args={[0.26, 0.9, 2.9]} />
      </mesh>
      <group position={engineAt}>
        <mesh geometry={parts.nacelle} material={parts.paint} castShadow />
        <mesh position={[0, 0, 0.02]} rotation={[0, Math.PI, 0]} material={parts.lip}>
          <torusGeometry args={[0.86, 0.07, 12, 48]} />
        </mesh>
        <mesh position={[0, 0, 0.6]} rotation={[0, Math.PI, 0]} material={parts.fan}>
          <circleGeometry args={[0.8, 48]} />
        </mesh>
        <mesh position={[0, 0, 0.38]} rotation={[-Math.PI / 2, 0, 0]} material={parts.lip}>
          <coneGeometry args={[0.22, 0.45, 32]} />
        </mesh>
        <mesh position={[0, 0, 3.55]} rotation={[Math.PI / 2, 0, 0]} material={parts.fan}>
          <coneGeometry args={[0.5, 0.9, 32]} />
        </mesh>
      </group>
    </group>
  );
}

/* ——— the cabin ——— */

function Cabin({
  layout,
  seats,
  selected,
  noWindowRows,
  focus,
}: {
  layout: CabinLayout;
  seats: Seat[];
  selected: Set<string>;
  noWindowRows: { left: Set<number>; right: Set<number> };
  /** The window being looked through (row index and side): its blind is fully up. */
  focus: { row: number; side: 1 | -1 } | null;
}) {
  const xs = useMemo(() => columnX(layout), [layout]);
  const W = halfWidthOf(xs);
  const { front, back, length, mid } = cabinBounds(layout);
  const n = layout.rows.length;

  const textures = useMemo(
    () => ({ fabric: fabricTexture(), carpet: carpetTexture(), exit: exitTexture(), curtain: curtainTexture() }),
    [],
  );

  const mat = useMemo(() => {
    const std = (color: string, roughness = 0.6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    const carpetMap = (repeatX: number, repeatY: number) => {
      const t = textures.carpet?.clone();
      if (t) {
        t.repeat.set(repeatX, repeatY);
        t.needsUpdate = true;
      }
      return t ?? null;
    };
    return {
      panel: std("#ece7de", 0.55),
      bezel: std("#f5f1ea", 0.4),
      wall: std("#e2dcd1", 0.7),
      grille: std("#3a3a3f", 0.8),
      bin: std("#f3efe8", 0.45),
      seam: std("#b9b2a6", 0.6),
      ceiling: std("#f3eee7", 0.95, 0, { side: THREE.DoubleSide, emissive: new THREE.Color("#2b241c"), emissiveIntensity: 1 }),
      psu: std("#dcd6cb", 0.5),
      bulkhead: std("#e4ded3", 0.6),
      kick: std("#5a554e", 0.7),
      shade: std("#f1ede4", 0.85, 0, { side: THREE.DoubleSide }),
      glass: new THREE.MeshStandardMaterial({ color: "#bcd4ea", transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.1, depthWrite: false }),
      fabric: std("#ffffff", 0.92, 0, { map: textures.fabric }),
      cover: std("#f2ede3", 0.9, 0, { map: textures.fabric }),
      shell: std("#8e8a84", 0.42, 0.05),
      tray: std("#a29e97", 0.45, 0.05),
      screen: std("#0d1117", 0.15, 0.2, { emissive: new THREE.Color("#22344d"), emissiveIntensity: 0.9 }),
      frame: std("#2a2a2e", 0.35, 0.8),
      armrest: std("#6d6a66", 0.5),
      carpet: std("#4c5060", 0.95, 0, { map: carpetMap(W * 1.2, length * 0.7) }),
      aisle: std("#7a4a36", 0.95, 0, { map: carpetMap(AISLE_W * 1.5, length * 0.7) }),
      floorLight: new THREE.MeshBasicMaterial({ color: "#9c7a4c" }),
      cove: new THREE.MeshBasicMaterial({ color: "#ffdcb0", toneMapped: false }),
      reading: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
      exit: new THREE.MeshBasicMaterial({ map: textures.exit, toneMapped: false }),
      curtain: std("#2b3446", 0.95, 0, { map: textures.curtain }),
    };
  }, [textures, W, length]);

  const geo = useMemo(
    () => ({
      panel: { 1: { hole: panelGeometry(1, true), solid: panelGeometry(1, false) }, [-1]: { hole: panelGeometry(-1, true), solid: panelGeometry(-1, false) } },
      bezel: { 1: bezelGeometry(1), [-1]: bezelGeometry(-1) },
      shade: new THREE.PlaneGeometry(HOLE_W - 0.01, 0.15).rotateY(Math.PI / 2),
      glass: new THREE.PlaneGeometry(HOLE_W + 0.02, HOLE_H + 0.02).rotateY(Math.PI / 2),
      cushion: roundedBox(SEAT_W - 0.08, 0.13, 0.48, 0.07),
      backrest: backrestGeometry(),
      cover: roundedBox(0.3, 0.15, 0.014, 0.012),
      shell: roundedBox(SEAT_W - 0.1, 0.6, 0.025, 0.02),
      tray: roundedBox(0.34, 0.2, 0.006, 0.006),
      screen: new THREE.PlaneGeometry(0.21, 0.13),
      leg: roundedBox(0.045, 0.4, 0.34, 0.02),
      armrest: roundedBox(0.05, 0.05, 0.44, 0.02),
      support: roundedBox(0.035, 0.22, 0.035, 0.012),
      psu: roundedBox(0.48, 0.02, PITCH - 0.05, 0.008),
      lamp: new THREE.CylinderGeometry(0.022, 0.022, 0.01, 20),
      seam: new THREE.BoxGeometry(0.01, 0.34, 0.008),
      latch: roundedBox(0.012, 0.03, 0.14, 0.004),
    }),
    [],
  );
  const bins = useMemo(() => ({ 1: binGeometry(1, W, length), [-1]: binGeometry(-1, W, length) }), [W, length]);
  const ceiling = useMemo(() => ceilingGeometry(W, length), [W, length]);

  /* Window panels along both walls, with spare blank panels fore and aft. */
  const walls = useMemo(() => {
    const out = {
      1: { hole: [] as THREE.Matrix4[], solid: [] as THREE.Matrix4[], fittings: [] as THREE.Matrix4[], rows: [] as number[] },
      [-1]: { hole: [] as THREE.Matrix4[], solid: [] as THREE.Matrix4[], fittings: [] as THREE.Matrix4[], rows: [] as number[] },
    };
    for (const side of [1, -1] as const) {
      const blocked = side === -1 ? noWindowRows.left : noWindowRows.right;
      for (let k = -2; k <= n + 1; k += 1) {
        const base = m4([side * W, SILL, slotZ(k)], [0, 0, side * TILT]);
        const open = k >= 0 && k < n && !blocked.has(layout.rows[k]);
        (open ? out[side].hole : out[side].solid).push(base);
        if (open) {
          out[side].fittings.push(base);
          out[side].rows.push(k);
        }
      }
    }
    return out;
  }, [layout, n, W, noWindowRows]);

  const windowParts = useMemo(() => {
    const shades: THREE.Matrix4[] = [];
    const glass: THREE.Matrix4[] = [];
    for (const side of [1, -1] as const)
      walls[side].fittings.forEach((base, i) => {
        // Blinds mostly up, a few drawn part way, as on a real flight; the
        // window being looked through is fully open (only the blind's lip shows).
        const row = walls[side].rows[i];
        const open = focus && focus.side === side && Math.abs(focus.row - row) <= 0;
        const drop = open ? 0 : [0.0, 0.03, 0.0, 0.1, 0.0, 0.0, 0.05][(row * 3 + (side > 0 ? 1 : 0)) % 7];
        const h = 0.018 + drop;
        shades.push(base.clone().multiply(m4([side * 0.075, HOLE_Y + HOLE_H / 2 - h / 2, 0], [0, 0, 0], [1, h / 0.15, 1])));
        glass.push(base.clone().multiply(m4([side * (REVEAL - 0.005), HOLE_Y, 0])));
      });
    return { shades, glass };
  }, [walls, focus]);

  /* Seats, their colour, and the parts every seat repeats. */
  const seatParts = useMemo(() => {
    const byId = new Map(seats.map((s) => [s.id, s]));
    const tint = { selected: new THREE.Color("#c98a55"), free: new THREE.Color("#4b6283"), taken: new THREE.Color("#7a7b80") };
    const at: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const arms = new Map<string, THREE.Matrix4>();
    const lampsOn = new Set<string>();
    layout.rows.forEach((row, i) =>
      layout.columns.forEach((letter, c) => {
        const seat = byId.get(`${row}${letter}`);
        if (!seat) return;
        const x = xs[c];
        const z = rowZ(i);
        at.push(m4([x, 0, z]));
        colors.push(selected.has(seat.id) ? tint.selected : seat.available ? tint.free : tint.taken);
        if (selected.has(seat.id)) lampsOn.add(`${i}:${seatSide(layout, letter)}`);
        for (const edge of [x - SEAT_W / 2, x + SEAT_W / 2]) arms.set(`${i}:${edge.toFixed(3)}`, m4([edge, 0, z]));
      }),
    );
    const local = (p: V3, r?: V3) => at.map((m) => m.clone().multiply(m4(p, r)));
    const armAt = [...arms.values()];
    return {
      colors,
      cushion: local([0, 0.46, -0.03]),
      backrest: at,
      cover: local([0, 1.03, 0.17], [-0.12, 0, 0]),
      shell: local([0, 0.8, 0.322], [-0.03, 0, 0]),
      screen: local([0, 0.97, 0.337], [-0.03, 0, 0]),
      tray: local([0, 0.66, 0.336], [-0.03, 0, 0]),
      leg: local([0, 0.2, -0.05]),
      armrest: armAt.map((m) => m.clone().multiply(m4([0, 0.66, 0.0]))),
      support: armAt.map((m) => m.clone().multiply(m4([0, 0.55, -0.17]))),
      lampsOn,
    };
  }, [seats, layout, xs, selected]);

  /* Passenger service units under the bins, with three reading lights a row. */
  const service = useMemo(() => {
    const units: THREE.Matrix4[] = [];
    const lamps: THREE.Matrix4[] = [];
    const lampColors: THREE.Color[] = [];
    const on = new THREE.Color("#fff1cf");
    const off = new THREE.Color("#8d877d");
    for (const side of [1, -1] as const)
      layout.rows.forEach((_, i) => {
        units.push(m4([side * (W - 0.33), 1.588, slotZ(i)]));
        const lit = seatParts.lampsOn.has(`${i}:${side === 1 ? "right" : "left"}`);
        for (const dx of [0.18, 0.33, 0.48]) {
          lamps.push(m4([side * (W - dx), 1.575, rowZ(i) + 0.05]));
          lampColors.push(lit ? on : off);
        }
      });
    return { units, lamps, lampColors };
  }, [layout, W, seatParts.lampsOn]);

  /* Bin door seams and latches every two rows. */
  const binDetail = useMemo(() => {
    const seams: THREE.Matrix4[] = [];
    const latches: THREE.Matrix4[] = [];
    for (const side of [1, -1] as const)
      for (let k = -1; k <= n + 1; k += 2) {
        const z = slotZ(k) + PITCH / 2;
        if (z < front + 0.2 || z > back - 0.2) continue;
        seams.push(m4([side * (W - 0.665), 1.8, z], [0, 0, side * 0.12]));
        latches.push(m4([side * (W - 0.64), 1.93, z + PITCH], [0, 0, side * 0.35]));
      }
    return { seams, latches };
  }, [n, W, front, back]);

  const aisles = layout.aisleAfter.map((a) => (xs[a] + xs[a + 1]) / 2);

  return (
    <group>
      {/* Floor: seat-area carpet, aisle runners and their floor-path lights. */}
      <mesh position={[0, 0, mid]} rotation={[-Math.PI / 2, 0, 0]} material={mat.carpet} receiveShadow>
        <planeGeometry args={[W * 2, length]} />
      </mesh>
      {aisles.map((x) => (
        <group key={x}>
          <mesh position={[x, 0.004, mid]} rotation={[-Math.PI / 2, 0, 0]} material={mat.aisle} receiveShadow>
            <planeGeometry args={[AISLE_W - 0.08, length]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[x + (s * (AISLE_W - 0.08)) / 2, 0.008, mid]} material={mat.floorLight}>
              <boxGeometry args={[0.012, 0.006, length - 0.2]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Sidewalls: lower wall and air-return grille, then the window panels. */}
      {([1, -1] as const).map((side) => (
        <group key={side}>
          <mesh position={[side * (W + 0.02), SILL / 2, mid]} material={mat.wall} castShadow receiveShadow>
            <boxGeometry args={[0.05, SILL, length]} />
          </mesh>
          <mesh position={[side * (W - 0.008), 0.12, mid]} material={mat.grille}>
            <boxGeometry args={[0.012, 0.06, length - 0.1]} />
          </mesh>
          <Parts geometry={geo.panel[side].hole} material={mat.panel} matrices={walls[side].hole} />
          <Parts geometry={geo.panel[side].solid} material={mat.panel} matrices={walls[side].solid} />
          <Parts geometry={geo.bezel[side]} material={mat.bezel} matrices={walls[side].fittings} />
          {/* Overhead bins with their seams and latches; the cove light above. */}
          <mesh geometry={bins[side]} material={mat.bin} position={[0, 0, front]} castShadow receiveShadow />
          <mesh position={[side * (W - 0.33), 2.128, mid]} material={mat.cove}>
            <boxGeometry args={[0.03, 0.012, length - 0.4]} />
          </mesh>
        </group>
      ))}
      <Parts geometry={geo.shade} material={mat.shade} matrices={windowParts.shades} />
      <Parts geometry={geo.glass} material={mat.glass} matrices={windowParts.glass} shadow={false} />
      <Parts geometry={geo.seam} material={mat.seam} matrices={binDetail.seams} shadow={false} />
      <Parts geometry={geo.latch} material={mat.grille} matrices={binDetail.latches} shadow={false} />
      <Parts geometry={geo.psu} material={mat.psu} matrices={service.units} shadow={false} />
      <Parts geometry={geo.lamp} material={mat.reading} matrices={service.lamps} colors={service.lampColors} shadow={false} />

      <mesh geometry={ceiling} material={mat.ceiling} position={[0, 0, mid]} castShadow receiveShadow />

      {/* Front bulkhead: kick panel, galley curtain and EXIT sign; the rear wall. */}
      {[front, back].map((z) => (
        <group key={z}>
          <mesh position={[0, 1.25, z]} material={mat.bulkhead} receiveShadow>
            <boxGeometry args={[W * 2 + 0.4, 2.5, 0.1]} />
          </mesh>
          <mesh position={[0, 0.12, z + (z === front ? 0.055 : -0.055)]} material={mat.kick}>
            <boxGeometry args={[W * 2, 0.24, 0.01]} />
          </mesh>
        </group>
      ))}
      {aisles.map((x) => (
        <group key={x} position={[x, 0, front + 0.06]}>
          <mesh position={[0, 0.98, 0]} material={mat.curtain}>
            <planeGeometry args={[AISLE_W + 0.1, 1.92]} />
          </mesh>
          <mesh position={[0, 2.06, 0.01]} material={mat.exit}>
            <planeGeometry args={[0.3, 0.12]} />
          </mesh>
        </group>
      ))}

      {/* Seats. */}
      <Parts geometry={geo.cushion} material={mat.fabric} matrices={seatParts.cushion} colors={seatParts.colors} />
      <Parts geometry={geo.backrest} material={mat.fabric} matrices={seatParts.backrest} colors={seatParts.colors} />
      <Parts geometry={geo.cover} material={mat.cover} matrices={seatParts.cover} />
      <Parts geometry={geo.shell} material={mat.shell} matrices={seatParts.shell} />
      <Parts geometry={geo.tray} material={mat.tray} matrices={seatParts.tray} shadow={false} />
      <Parts geometry={geo.screen} material={mat.screen} matrices={seatParts.screen} shadow={false} />
      <Parts geometry={geo.leg} material={mat.frame} matrices={seatParts.leg} />
      <Parts geometry={geo.armrest} material={mat.armrest} matrices={seatParts.armrest} />
      <Parts geometry={geo.support} material={mat.armrest} matrices={seatParts.support} />
    </group>
  );
}

/** Eases the camera to a seat's eye point and view target over FLY_SECONDS. */
function CameraRig({ layout, seat }: { layout: CabinLayout; seat: Seat | null }) {
  const { camera } = useThree();
  const xs = useMemo(() => columnX(layout), [layout]);
  const halfWidth = halfWidthOf(xs);
  const flight = useRef({ t: 1, fromPos: new THREE.Vector3(), fromLook: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3() });
  const look = useRef(new THREE.Vector3(0, 1.1, -10));

  useEffect(() => {
    const target = new THREE.Vector3();
    const lookAt = new THREE.Vector3();
    if (!seat) {
      // Overview from the back of the cabin, looking forward down the aisle.
      target.set(0, 1.62, cabinBounds(layout).back - 0.6);
      lookAt.set(0, 1.0, -6);
    } else {
      const c = layout.columns.indexOf(seat.letter);
      const r = layout.rows.indexOf(seat.row);
      const x = xs[c] ?? 0;
      const z = rowZ(Math.max(0, r));
      const position = seatPosition(layout, seat.letter);
      const side = seatSide(layout, seat.letter) === "left" ? -1 : 1;
      if (position === "window") {
        // Sitting back in the seat, looking out and down past the wing.
        target.set(x - side * 0.02, EYE, z - 0.02);
        lookAt.set(side * (halfWidth + 3), WINDOW_Y - 0.75, z + 0.1);
      } else if (position === "aisle") {
        target.set(x, EYE, z + 0.05);
        lookAt.set(x, 1.0, z - 8);
      } else {
        target.set(x, EYE, z + 0.05);
        lookAt.set(side * (halfWidth + 1), WINDOW_Y, z - 0.25);
      }
    }
    flight.current = { t: 0, fromPos: camera.position.clone(), fromLook: look.current.clone(), toPos: target, toLook: lookAt };
  }, [seat, layout, xs, halfWidth, camera]);

  useFrame((_, delta) => {
    const f = flight.current;
    if (f.t >= 1) return;
    f.t = Math.min(1, f.t + delta / FLY_SECONDS);
    const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2; // ease in-out cubic
    camera.position.lerpVectors(f.fromPos, f.toPos, k);
    look.current.lerpVectors(f.fromLook, f.toLook, k);
    camera.lookAt(look.current);
  });
  return null;
}

/** The sun: a shadow-casting light outside, aimed at the middle of the cabin. */
function SunLight({ sun, layout }: { sun: SunView; layout: CabinLayout }) {
  const { mid, length } = cabinBounds(layout);
  const target = useMemo(() => new THREE.Object3D(), []);
  const light = sunLight(sun.altitude);
  const dir = sunDirection(sun);
  const reach = length / 2 + 4;
  return (
    <>
      <primitive object={target} position={[0, 1, mid]} />
      <directionalLight
        target={target}
        position={[dir.x * 30, dir.y * 30 + 1, mid + dir.z * 30]}
        intensity={light.intensity * 2.2}
        color={light.color}
        castShadow={sun.altitude > -6}
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={4}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={1}
        shadow-camera-far={80}
      />
    </>
  );
}

export default function CabinPreview3D({
  layout,
  seats,
  selected,
  focusSeat,
  sun,
}: {
  layout: CabinLayout;
  seats: Seat[];
  selected: string[];
  focusSeat: Seat | null;
  sun: SunView;
}) {
  const noWindowRows = useMemo(() => {
    const left = new Set<number>();
    const right = new Set<number>();
    for (const s of seats) {
      if (!s.flags.noWindow) continue;
      (seatSide(layout, s.letter) === "left" ? left : right).add(s.row);
    }
    return { left, right };
  }, [seats, layout]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const focus = useMemo(() => {
    if (!focusSeat || seatPosition(layout, focusSeat.letter) !== "window") return null;
    return { row: layout.rows.indexOf(focusSeat.row), side: (seatSide(layout, focusSeat.letter) === "left" ? -1 : 1) as 1 | -1 };
  }, [focusSeat, layout]);
  const { back, mid, length } = cabinBounds(layout);
  const W = halfWidthOf(columnX(layout));
  const wingZ = rowZ(Math.floor(layout.rows.length * 0.42)) - 2.2;
  const night = sun.altitude < -6;
  const cabinLights = Math.max(2, Math.min(5, Math.round(length / 5)));

  return (
    <Canvas
      className="cabin-canvas"
      dpr={[1, 1.5]}
      shadows={{ type: THREE.PCFShadowMap }}
      camera={{ position: [0, 1.62, back - 0.6], fov: 62, near: 0.05, far: 6000 }}
      gl={{ antialias: false, powerPreference: "high-performance", toneMappingExposure: 1.05 }}
      aria-label="3D preview of the cabin and the view from the selected seat"
      role="img"
    >
      {/* Soft reflections for the paint, metal and plastics, drawn once. */}
      <Environment resolution={64} frames={1} environmentIntensity={night ? 0.25 : 0.6}>
        <Lightformer form="rect" intensity={0.8} color="#fff1de" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
        <Lightformer form="rect" intensity={0.8} color={night ? "#2a3550" : "#bcd3ee"} position={[8, 1, 0]} rotation-y={-Math.PI / 2} scale={[20, 6, 1]} />
        <Lightformer form="rect" intensity={0.8} color={night ? "#2a3550" : "#bcd3ee"} position={[-8, 1, 0]} rotation-y={Math.PI / 2} scale={[20, 6, 1]} />
      </Environment>
      {/* Even LED cabin light: a bright sky/ground fill plus soft lamps well
          below the ceiling (close to it they burn hot spots into it). */}
      <hemisphereLight args={["#fff6ea", "#5a4a3e", night ? 0.45 : 0.9]} />
      {Array.from({ length: cabinLights }, (_, i) => (
        <pointLight
          key={i}
          position={[0, 1.75, mid - length / 2 + ((i + 0.5) * length) / cabinLights]}
          intensity={night ? 1.6 : 1.1}
          distance={9}
          decay={1.4}
          color={night ? "#ffc98f" : "#fff0dc"}
        />
      ))}
      <SunLight sun={sun} layout={layout} />
      <Outside sun={sun} />
      <Cabin layout={layout} seats={seats} selected={selectedSet} noWindowRows={noWindowRows} focus={focus} />
      {/* The wings sit below the floor, outside the fuselage, near mid-cabin. */}
      <group position={[W + 0.15, -0.3, wingZ]}>
        <Wing />
      </group>
      <group position={[-(W + 0.15), -0.3, wingZ]} scale={[-1, 1, 1]}>
        <Wing />
      </group>
      <CameraRig layout={layout} seat={focusSeat} />
      {/* What makes it read as a photograph rather than a model: contact
          shadows where parts meet (ambient occlusion), light bleeding softly
          from the lamps and windows, clean edges and a gentle lens falloff. */}
      <EffectComposer multisampling={0}>
        <N8AO aoRadius={0.4} distanceFalloff={0.6} intensity={2.2} quality="high" />
        <Bloom luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.4} mipmapBlur />
        <SMAA />
        <Vignette offset={0.3} darkness={0.45} />
      </EffectComposer>
    </Canvas>
  );
}
