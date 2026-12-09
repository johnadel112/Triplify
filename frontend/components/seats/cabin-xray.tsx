"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Bloom, EffectComposer, N8AO, Noise, SMAA, ToneMapping } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, NoiseEffect, ToneMappingEffect, ToneMappingMode, type Effect, type EffectComposer as Composer } from "postprocessing";
import { seatPosition, seatSide, type CabinLayout, type Seat } from "@/lib/seats/types";
import { seatPanorama, zoneRows, ZONE_LABEL, type SeatPanorama } from "@/lib/seats/cabin-panorama";

/**
 * FLT-28 bonus: the seat preview in three stages.
 *
 * 1 Cabin: the whole aircraft as an x-ray diagram, built from the flight's
 *   own seat map (a dark translucent fuselage with glowing cream frames,
 *   windows and seat outlines; your seats glow amber, taken seats are dim;
 *   a beam shows where the sun comes in at the chosen moment of the flight).
 * 2 Zone: the camera flies to the zone of the seat in focus.
 * 3 Seat: a 600 ms cross-fade into a rendered 360° view from that seat
 *   (tools/cabin: a path-traced A320 cabin), on an inverted sphere you can
 *   drag to look around, within limits.
 *
 * The nose points along -z; the aircraft's right side (seat F) is +x; metres.
 */

export interface SunView {
  /** Sun direction relative to the nose in degrees: negative = left, positive = right. */
  relative: number;
  /** Sun altitude above the horizon in degrees. */
  altitude: number;
}

type Stage = "cabin" | "zone" | "seat";

const SEAT_W = 0.5;
const AISLE_W = 0.55;
const PITCH = 0.82;
const EYE = 1.15;
const CENTRE_Y = 0.95;
const WINDOW_Y = 1.05;
const FLY_SECONDS = 1.1;
const FADE_SECONDS = 0.6;
const GRAIN = 0.3;
const YAW_LIMIT = THREE.MathUtils.degToRad(105);
const PITCH_MIN = THREE.MathUtils.degToRad(-50);
const PITCH_MAX = THREE.MathUtils.degToRad(40);

const CREAM = new THREE.Color("#f6e7c8");
const AMBER = new THREE.Color("#ffad5c");
const GOLD = new THREE.Color("#ffd58a");

/* ——— layout ——— */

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

const rowZ = (index: number) => index * PITCH;

function geometryOf(layout: CabinLayout) {
  const xs = columnX(layout);
  const halfWidth = (xs[xs.length - 1] ?? 0) + SEAT_W / 2 + 0.2;
  const radius = halfWidth + 0.3;
  const front = -1.4;
  const back = rowZ(layout.rows.length - 1) + 1.4;
  return { xs, halfWidth, radius, front, back, mid: (front + back) / 2, length: back - front };
}
type CabinGeometry = ReturnType<typeof geometryOf>;

function seatSpot(layout: CabinLayout, cabin: CabinGeometry, seat: Seat) {
  const side = seatSide(layout, seat.letter) === "left" ? -1 : 1;
  return {
    x: cabin.xs[layout.columns.indexOf(seat.letter)] ?? 0,
    z: rowZ(Math.max(0, layout.rows.indexOf(seat.row))),
    side,
  };
}

function sunDirection(sun: SunView) {
  const r = THREE.MathUtils.degToRad(sun.relative);
  const a = THREE.MathUtils.degToRad(sun.altitude);
  return new THREE.Vector3(Math.sin(r) * Math.cos(a), Math.sin(a), -Math.cos(r) * Math.cos(a)).normalize();
}

/* ——— geometry ——— */

/** Line segments from a list of polylines, every vertex coloured. */
function linesGeometry(polylines: { points: THREE.Vector3[]; color: THREE.Color; closed?: boolean }[]) {
  const positions: number[] = [];
  const colors: number[] = [];
  for (const { points, color, closed } of polylines) {
    const n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

/** Fuselage profile: radius along the length (nose cone, cabin, tail cone), as [r, z]. */
function fuselageProfile(c: CabinGeometry) {
  const pts: [number, number][] = [];
  const nose = 4.2;
  const tail = 7.5;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    pts.push([c.radius * Math.sqrt(1 - (1 - t) ** 2) * 0.98 + 0.02 * t, c.front - nose * (1 - t)]);
  }
  pts.push([c.radius, c.back]);
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    pts.push([c.radius * (1 - 0.82 * t ** 1.4), c.back + tail * t]);
  }
  return pts;
}

function shellGeometry(c: CabinGeometry) {
  // Lathe around y, then turn it so that y runs along -z.
  const profile = fuselageProfile(c).map(([r, z]) => new THREE.Vector2(Math.max(r, 0.001), -z));
  const g = new THREE.LatheGeometry(profile, 72);
  g.rotateX(-Math.PI / 2);
  g.translate(0, CENTRE_Y, 0);
  return g;
}

function frameLines(c: CabinGeometry) {
  const lines: Parameters<typeof linesGeometry>[0] = [];
  const ring = (r: number, z: number) =>
    Array.from({ length: 64 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * r, CENTRE_Y + Math.sin(a) * r, z);
    });
  const frame = CREAM.clone().multiplyScalar(0.16);
  for (let z = c.front; z <= c.back + 0.01; z += 0.533) lines.push({ points: ring(c.radius, z), color: frame, closed: true });
  // Stringers along the whole profile, brighter at the crown and the floor line.
  const profile = fuselageProfile(c);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const strong = k === 3 || k === 9;
    lines.push({
      points: profile.map(([r, z]) => new THREE.Vector3(Math.cos(a) * r, CENTRE_Y + Math.sin(a) * r, z)),
      color: CREAM.clone().multiplyScalar(strong ? 0.5 : 0.2),
    });
  }
  // Floor edges and aisle edges.
  const floorHalf = Math.sqrt(c.radius ** 2 - CENTRE_Y ** 2);
  for (const x of [-floorHalf, floorHalf, -AISLE_W / 2, AISLE_W / 2]) {
    lines.push({
      points: [new THREE.Vector3(x, 0, c.front), new THREE.Vector3(x, 0, c.back)],
      color: CREAM.clone().multiplyScalar(Math.abs(x) < 1 ? 0.3 : 0.45),
    });
  }
  return linesGeometry(lines);
}

function windowLines(c: CabinGeometry) {
  const lines: Parameters<typeof linesGeometry>[0] = [];
  const w = 0.24;
  const h = 0.34;
  const r = 0.09;
  const dy = WINDOW_Y - CENTRE_Y;
  const wallX = Math.sqrt(c.radius ** 2 - dy * dy) - 0.01;
  const color = CREAM.clone().multiplyScalar(1.5);
  for (let z = c.front + 0.5; z < c.back - 0.2; z += 0.533) {
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      const corners: [number, number, number][] = [
        [w / 2 - r, h / 2 - r, 0],
        [-w / 2 + r, h / 2 - r, 90],
        [-w / 2 + r, -h / 2 + r, 180],
        [w / 2 - r, -h / 2 + r, 270],
      ];
      for (const [cx, cy, start] of corners) {
        for (let i = 0; i <= 4; i++) {
          const a = THREE.MathUtils.degToRad(start + (90 * i) / 4);
          pts.push(new THREE.Vector3(side * wallX, WINDOW_Y + cy + r * Math.sin(a), z + cx + r * Math.cos(a)));
        }
      }
      lines.push({ points: pts, color, closed: true });
    }
  }
  return linesGeometry(lines);
}

function wingLines(c: CabinGeometry) {
  const lines: Parameters<typeof linesGeometry>[0] = [];
  const root = c.mid - 1.5;
  const y = -0.35;
  const color = CREAM.clone().multiplyScalar(0.35);
  for (const side of [-1, 1]) {
    const x0 = side * c.radius * 0.9;
    const x1 = side * (c.radius + 12.5);
    const sweep = 6.2;
    lines.push({
      points: [
        new THREE.Vector3(x0, y, root - 2.4),
        new THREE.Vector3(x1, y + 0.9, root - 2.4 + sweep),
        new THREE.Vector3(x1, y + 0.9, root - 2.4 + sweep + 1.3),
        new THREE.Vector3(x0, y, root + 2.6),
      ],
      color,
      closed: false,
    });
    // Engine under the wing.
    const ex = side * (c.radius + 3.6);
    const ring = (z: number, rr: number) =>
      Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return new THREE.Vector3(ex + Math.cos(a) * rr, y - 0.9 + Math.sin(a) * rr, z);
      });
    lines.push({ points: ring(root - 2.6, 0.95), color, closed: true });
    lines.push({ points: ring(root + 0.6, 0.7), color, closed: true });
  }
  return linesGeometry(lines);
}

/** One seat's outline (cushion and leaning backrest) and its solid form. */
const SEAT_PARTS = (() => {
  const cushion = new THREE.BoxGeometry(0.44, 0.1, 0.46);
  cushion.translate(0, 0.42, 0);
  const back = new THREE.BoxGeometry(0.44, 0.64, 0.09);
  back.translate(0, 0.32, 0);
  back.rotateX(0.2);
  back.translate(0, 0.45, 0.23);
  const solid = mergeGeometries([cushion, back])!;
  const edges = [new THREE.EdgesGeometry(cushion), new THREE.EdgesGeometry(back)];
  const outline: THREE.Vector3[] = [];
  for (const e of edges) {
    const p = e.getAttribute("position");
    for (let i = 0; i < p.count; i++) outline.push(new THREE.Vector3().fromBufferAttribute(p, i));
  }
  return { solid, outline };
})();

function seatStyle(seat: Seat, selected: Set<string>, recommended: Set<string>) {
  if (selected.has(seat.id)) return { line: AMBER.clone().multiplyScalar(3), fill: AMBER.clone().multiplyScalar(0.9) };
  if (!seat.available) return { line: CREAM.clone().multiplyScalar(0.18), fill: new THREE.Color("#1a1d26") };
  if (recommended.has(seat.id)) return { line: GOLD.clone().multiplyScalar(1.1), fill: new THREE.Color("#3a2f1f") };
  return { line: CREAM.clone().multiplyScalar(0.85), fill: new THREE.Color("#262a35") };
}

/* ——— scene parts ——— */

function Shell({ cabin }: { cabin: CabinGeometry }) {
  const shell = useMemo(() => shellGeometry(cabin), [cabin]);
  const frames = useMemo(() => frameLines(cabin), [cabin]);
  const windows = useMemo(() => windowLines(cabin), [cabin]);
  const wings = useMemo(() => wingLines(cabin), [cabin]);
  const rim = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { color: { value: CREAM.clone().multiplyScalar(1.4) } },
        vertexShader: /* glsl */ `
          varying vec3 vNormal; varying vec3 vView;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vNormal = normalize(mat3(modelMatrix) * normal);
            vView = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; varying vec3 vNormal; varying vec3 vView;
          void main() {
            float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
            gl_FragColor = vec4(color * pow(edge, 3.5), pow(edge, 3.5) * 0.9);
          }`,
      }),
    [],
  );
  const floorHalf = Math.sqrt(cabin.radius ** 2 - CENTRE_Y ** 2);
  return (
    <group>
      {/* Dark translucent skin that reflects the sunset; the rim glow outlines it. */}
      <mesh geometry={shell} renderOrder={2}>
        <meshPhysicalMaterial
          color="#0c111c"
          metalness={0.55}
          roughness={0.28}
          clearcoat={1}
          clearcoatRoughness={0.2}
          transparent
          opacity={0.32}
          depthWrite={false}
          side={THREE.DoubleSide}
          envMapIntensity={1.6}
        />
      </mesh>
      <mesh geometry={shell} material={rim} renderOrder={3} />
      <mesh position={[0, 0, cabin.mid]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[floorHalf * 2, cabin.length]} />
        <meshStandardMaterial color="#0a0d15" roughness={0.6} metalness={0.2} transparent opacity={0.75} />
      </mesh>
      <lineSegments geometry={frames}>
        <lineBasicMaterial vertexColors transparent depthWrite={false} />
      </lineSegments>
      <lineSegments geometry={windows}>
        <lineBasicMaterial vertexColors transparent depthWrite={false} />
      </lineSegments>
      <lineSegments geometry={wings}>
        <lineBasicMaterial vertexColors transparent depthWrite={false} />
      </lineSegments>
    </group>
  );
}

function Seats({
  layout,
  seats,
  cabin,
  selected,
  recommended,
}: {
  layout: CabinLayout;
  seats: Seat[];
  cabin: CabinGeometry;
  selected: Set<string>;
  recommended: Set<string>;
}) {
  const fills = useRef<THREE.InstancedMesh>(null);
  const outline = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    for (const seat of seats) {
      const { x, z } = seatSpot(layout, cabin, seat);
      const { line } = seatStyle(seat, selected, recommended);
      for (const p of SEAT_PARTS.outline) {
        positions.push(p.x + x, p.y, p.z + z);
        colors.push(line.r, line.g, line.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return g;
  }, [layout, seats, cabin, selected, recommended]);

  useEffect(() => {
    const mesh = fills.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    seats.forEach((seat, i) => {
      const { x, z } = seatSpot(layout, cabin, seat);
      mesh.setMatrixAt(i, m.makeTranslation(x, 0, z));
      mesh.setColorAt(i, seatStyle(seat, selected, recommended).fill);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [layout, seats, cabin, selected, recommended]);

  return (
    <group>
      <instancedMesh ref={fills} args={[SEAT_PARTS.solid, undefined, seats.length]} key={seats.length}>
        <meshStandardMaterial roughness={0.5} metalness={0.1} transparent opacity={0.55} />
      </instancedMesh>
      <lineSegments geometry={outline}>
        <lineBasicMaterial vertexColors />
      </lineSegments>
    </group>
  );
}

/** Stage 2: the zone's rows lit on the floor, and a pulsing box round the seat. */
function ZoneMarker({
  layout,
  seats,
  cabin,
  seat,
  stage,
}: {
  layout: CabinLayout;
  seats: Seat[];
  cabin: CabinGeometry;
  seat: Seat | null;
  stage: Stage;
}) {
  const patch = useRef<THREE.Mesh>(null);
  const box = useRef<THREE.LineSegments>(null);
  const boxEdges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(SEAT_W + 0.06, 1.28, 0.72)), []);
  const span = useMemo(() => {
    if (!seat) return null;
    const [first, last] = zoneRows(layout, seats, seat.row);
    const z0 = rowZ(layout.rows.indexOf(first)) - PITCH / 2;
    const z1 = rowZ(layout.rows.indexOf(last)) + PITCH / 2;
    return { z: (z0 + z1) / 2, length: z1 - z0 };
  }, [layout, seats, seat]);
  const spot = seat ? seatSpot(layout, cabin, seat) : null;

  useFrame(({ clock }, delta) => {
    const material = patch.current?.material as THREE.MeshBasicMaterial | undefined;
    if (material) {
      const target = stage === "zone" && span ? 0.16 : 0;
      material.opacity += (target - material.opacity) * Math.min(1, delta * 5);
      patch.current!.visible = material.opacity > 0.005;
    }
    if (box.current) {
      (box.current.material as THREE.LineBasicMaterial).color.copy(AMBER).multiplyScalar(1.6 + Math.sin(clock.elapsedTime * 3) * 0.8);
    }
  });

  const floorHalf = Math.sqrt(cabin.radius ** 2 - CENTRE_Y ** 2);
  return (
    <group>
      {span && (
        <mesh ref={patch} position={[0, 0.01, span.z]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[floorHalf * 2, span.length]} />
          <meshBasicMaterial color={AMBER} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      )}
      {spot && stage !== "seat" && (
        <lineSegments ref={box} geometry={boxEdges} position={[spot.x, 0.64, spot.z + 0.08]}>
          <lineBasicMaterial color={AMBER} />
        </lineSegments>
      )}
    </group>
  );
}

/** Where the sun comes in: a warm beam from outside onto the sunny side. */
function SunBeam({ sun, cabin }: { sun: SunView; cabin: CabinGeometry }) {
  if (sun.altitude < -6) return null;
  const dir = sunDirection(sun);
  const side = dir.x < 0 ? -1 : 1;
  const hit = new THREE.Vector3(side * cabin.radius, WINDOW_Y, cabin.mid);
  const length = 9;
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const color = new THREE.Color(sun.altitude < 8 ? "#ff9a55" : "#ffd59a").multiplyScalar(1.6);
  return (
    <group>
      {[-2.4, 0, 2.4].map((dz) => {
        const start = hit.clone().add(new THREE.Vector3(0, 0, dz));
        const centre = start.clone().addScaledVector(dir, length / 2);
        return (
          <mesh key={dz} position={centre} quaternion={quaternion}>
            <cylinderGeometry args={[0.02, 0.14, length, 12, 1, true]} />
            <meshBasicMaterial color={color} transparent opacity={0.16} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        );
      })}
      <mesh position={hit.clone().addScaledVector(dir, length + 0.6)}>
        <sphereGeometry args={[0.45, 24, 16]} />
        <meshBasicMaterial color={color.clone().multiplyScalar(2)} />
      </mesh>
    </group>
  );
}

/* ——— stage 3 and the camera ——— */

const textureCache = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();
function loadPanorama(src: string, onLoad: () => void) {
  const cached = textureCache.get(src);
  if (cached) {
    if (cached.image) onLoad();
    return cached;
  }
  const texture = loader.load(src, (t) => {
    t.needsUpdate = true;
    onLoad();
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  textureCache.set(src, texture);
  return texture;
}

interface Look {
  yaw: number;
  pitch: number;
}

/**
 * Runs the stages: flies the camera, cross-fades the rendered view in over
 * the diagram (an inverted sphere centred on the camera), fades the ACES grade
 * out under it (the renders are already graded) and hides the diagram once
 * covered, so its depth adds no ambient occlusion to the view.
 */
function Director({
  stage,
  layout,
  cabin,
  seat,
  pano,
  look,
  children,
}: {
  stage: Stage;
  layout: CabinLayout;
  cabin: CabinGeometry;
  seat: Seat | null;
  pano: SeatPanorama | null;
  look: RefObject<Look>;
  children: ReactNode;
}) {
  const diagram = useRef<THREE.Group>(null);
  const sphere = useRef<THREE.Mesh>(null);
  const skin = useRef<THREE.MeshBasicMaterial>(null);
  const composer = useRef<Composer>(null);
  const tone = useRef<ToneMappingEffect | null>(null);
  const grain = useRef<NoiseEffect | null>(null);
  const glow = useRef<BloomEffect | null>(null);
  const shown = useRef<{ src: string; mirror: boolean } | null>(null);
  const orbit = useRef(-2.35);
  const aim = useRef(new THREE.Vector3(0, 0.6, cabin.mid));
  const from = useRef<{ pos: THREE.Vector3; aim: THREE.Vector3; fov: number } | null>(null);
  const flight = useRef(1);
  const [, setLoaded] = useState(0);

  // Start loading as soon as a seat is in focus, so stage 3 opens without a wait.
  useEffect(() => {
    if (pano) loadPanorama(pano.src, () => setLoaded((n) => n + 1));
  }, [pano]);

  // Each change of stage or seat starts a new flight from wherever the camera is.
  useEffect(() => {
    from.current = null;
    flight.current = 0;
  }, [stage, seat]);

  useFrame((state, delta) => {
    const camera = state.camera as THREE.PerspectiveCamera;
    if (!from.current) from.current = { pos: camera.position.clone(), aim: aim.current.clone(), fov: camera.fov };

    // Where this stage wants the camera.
    const spot = seat ? seatSpot(layout, cabin, seat) : null;
    const pos = new THREE.Vector3();
    const target = new THREE.Vector3();
    let fov = 38;
    if (stage === "cabin" || !spot) {
      orbit.current += delta * 0.05;
      const r = Math.max(cabin.length * 1.05, 18);
      pos.set(Math.sin(orbit.current) * r, r * 0.5, cabin.mid + 1.5 + Math.cos(orbit.current) * r);
      target.set(0, -0.4, cabin.mid + 1.5);
    } else if (stage === "zone") {
      pos.set(spot.side * 5.6, 4.4, spot.z + 4.6);
      target.set(spot.x * 0.4, 0.5, spot.z - 0.8);
      fov = 44;
    } else {
      pos.set(spot.x, EYE, spot.z);
      const heading = spot.side * (Math.PI / 2) + look.current.yaw;
      const p = look.current.pitch;
      target.set(spot.x + Math.sin(heading) * Math.cos(p), EYE + Math.sin(p), spot.z - Math.cos(heading) * Math.cos(p));
      fov = 75;
    }
    flight.current = Math.min(1, flight.current + delta / FLY_SECONDS);
    const t = flight.current;
    const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2; // ease in-out
    const f = from.current;
    camera.position.lerpVectors(f.pos, pos, k);
    aim.current.lerpVectors(f.aim, target, k);
    camera.lookAt(aim.current);
    camera.fov = THREE.MathUtils.lerp(f.fov, fov, k);
    camera.updateProjectionMatrix();

    // The rendered view: swap pictures only while faded out, then fade in
    // over the last 600 ms of the flight down to the seat.
    const mesh = sphere.current;
    const material = skin.current;
    if (!mesh || !material) return;
    mesh.position.copy(camera.position);
    const wanted = pano ? textureCache.get(pano.src) : undefined;
    const ready = Boolean(wanted?.image);
    const current = shown.current;
    const same = Boolean(current && pano && current.src === pano.src && current.mirror === pano.mirror);
    if (!same && material.opacity < 0.01 && ready && pano && wanted) {
      material.map = wanted;
      material.needsUpdate = true;
      shown.current = { src: pano.src, mirror: pano.mirror };
      mesh.scale.set(pano.mirror ? 1 : -1, 1, 1);
    }
    const show = stage === "seat" && same && ready && t > 1 - FADE_SECONDS / FLY_SECONDS;
    const step = delta / FADE_SECONDS;
    material.opacity = show ? Math.min(1, material.opacity + step) : Math.max(0, material.opacity - step);
    mesh.visible = material.opacity > 0.001;
    if (diagram.current) diagram.current.visible = material.opacity < 0.999;
    if (!tone.current && composer.current) {
      // The effect is not a prop-ref target (the wrapper serialises its props), so find it in the passes.
      for (const pass of composer.current.passes) {
        const effects = (pass as unknown as { effects?: Effect[] }).effects ?? [];
        tone.current = (effects.find((e) => e instanceof ToneMappingEffect) as ToneMappingEffect | undefined) ?? tone.current;
        grain.current = (effects.find((e) => e instanceof NoiseEffect) as NoiseEffect | undefined) ?? grain.current;
        glow.current = (effects.find((e) => e instanceof BloomEffect) as BloomEffect | undefined) ?? glow.current;
      }
    }
    if (tone.current) tone.current.blendMode.opacity.value = 1 - material.opacity;
    // Light grain on the diagram, barely any on the rendered view (it is already clean film).
    if (grain.current) grain.current.blendMode.opacity.value = THREE.MathUtils.lerp(GRAIN, 0.06, material.opacity);
    // Bloom outlines the diagram; on the bright render it would only wash it out.
    if (glow.current) glow.current.blendMode.opacity.value = 1 - 0.85 * material.opacity;
  });

  return (
    <>
      <group ref={diagram}>{children}</group>
      <mesh ref={sphere} renderOrder={10} visible={false}>
        <sphereGeometry args={[30, 96, 48]} />
        <meshBasicMaterial ref={skin} transparent opacity={0} depthTest={false} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <EffectComposer ref={composer} multisampling={0}>
        <N8AO aoRadius={0.6} distanceFalloff={0.5} intensity={1.4} quality="medium" />
        <Bloom luminanceThreshold={0.8} luminanceSmoothing={0.3} intensity={0.6} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <SMAA />
        <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={GRAIN} />
      </EffectComposer>
    </>
  );
}

export default function CabinXray({
  layout,
  seats,
  selected,
  recommended,
  focusSeat,
  sun,
}: {
  layout: CabinLayout;
  seats: Seat[];
  selected: string[];
  recommended: Set<string>;
  focusSeat: Seat | null;
  sun: SunView;
}) {
  const cabin = useMemo(() => geometryOf(layout), [layout]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const [stage, setStage] = useState<Stage>("cabin");
  const [lastFocus, setLastFocus] = useState(focusSeat?.id ?? null);
  // A new seat in focus takes the overview to its zone; no seat, back to the overview.
  if ((focusSeat?.id ?? null) !== lastFocus) {
    setLastFocus(focusSeat?.id ?? null);
    if (!focusSeat) setStage("cabin");
    else if (stage === "cabin") setStage("zone");
  }
  const pano = useMemo(() => (focusSeat ? seatPanorama(layout, seats, focusSeat) : null), [layout, seats, focusSeat]);
  const look = useRef<Look>({ yaw: 0, pitch: -0.08 });
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);

  function turn(dx: number, dy: number) {
    const l = look.current;
    l.yaw = THREE.MathUtils.clamp(l.yaw + dx, -YAW_LIMIT, YAW_LIMIT);
    l.pitch = THREE.MathUtils.clamp(l.pitch + dy, PITCH_MIN, PITCH_MAX);
  }

  function enterSeat() {
    look.current = { yaw: 0, pitch: -0.08 };
    setStage("seat");
  }

  const position = focusSeat ? seatPosition(layout, focusSeat.letter) : null;

  return (
    <div
      className={`xray stage-${stage}`}
      tabIndex={stage === "seat" ? 0 : -1}
      aria-label={stage === "seat" ? "View from the seat: drag or use the arrow keys to look around" : undefined}
      onPointerDown={(e) => {
        if (stage !== "seat" || (e.target as HTMLElement).closest("button")) return;
        drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const scale = 1.4 / e.currentTarget.clientWidth;
        turn((e.clientX - d.x) * scale * -1, (e.clientY - d.y) * scale);
        drag.current = { ...d, x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        if (stage !== "seat") return;
        const step = THREE.MathUtils.degToRad(8);
        const moves: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, step],
          ArrowDown: [0, -step],
        };
        const move = moves[e.key];
        if (move) {
          e.preventDefault();
          turn(...move);
        }
        if (e.key === "Escape") setStage("zone");
      }}
    >
      <Canvas
        className="cabin-canvas"
        dpr={[1, 1.75]}
        camera={{ position: [-20, 14, cabin.mid - 20], fov: 38, near: 0.05, far: 400 }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        aria-label="Diagram of the aircraft cabin with your seats, and the view from the seat in focus"
        role="img"
      >
        <color attach="background" args={["#070a12"]} />
        <fog attach="fog" args={["#070a12", 40, 90]} />
        {/* drei's "sunset" preset (Poly Haven venice_sunset, CC0), served from our own origin. */}
        <Environment files="/hdri/venice_sunset_1k.hdr" environmentIntensity={0.9} />
        <ambientLight intensity={0.25} />
        <directionalLight position={[-6, 9, -4]} intensity={0.8} color="#ffd9b0" />
        <Director stage={stage} layout={layout} cabin={cabin} seat={focusSeat} pano={pano} look={look}>
          <Shell cabin={cabin} />
          <Seats layout={layout} seats={seats} cabin={cabin} selected={selectedSet} recommended={recommended} />
          <ZoneMarker layout={layout} seats={seats} cabin={cabin} seat={focusSeat} stage={stage} />
          <SunBeam sun={sun} cabin={cabin} />
        </Director>
      </Canvas>

      <ol className="xray-steps" aria-label="Preview stages">
        {(["cabin", "zone", "seat"] as const).map((s, i) => (
          <li key={s} aria-current={stage === s ? "step" : undefined}>
            <span aria-hidden="true">{i + 1}</span>
            {s === "cabin" ? "Cabin" : s === "zone" ? (pano ? ZONE_LABEL[pano.zone] : "Zone") : "Seat view"}
          </li>
        ))}
      </ol>

      <div className="xray-actions">
        {stage === "cabin" && <p>Choose a seat on the map to fly to its part of the cabin.</p>}
        {stage === "zone" && focusSeat && (
          <>
            <button type="button" className="button button-small" onClick={enterSeat}>
              View from seat {focusSeat.id}
            </button>
            <button type="button" className="button button-light button-small" onClick={() => setStage("cabin")}>
              Whole cabin
            </button>
          </>
        )}
        {stage === "seat" && focusSeat && (
          <>
            <button type="button" className="button button-light button-small" onClick={() => setStage("zone")}>
              ← Back to the cabin
            </button>
            <p>
              Seat {focusSeat.id} · {pano ? ZONE_LABEL[pano.zone] : ""} {position}. Drag to look around. A rendered A320
              cabin, not this exact aircraft.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
