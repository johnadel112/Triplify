"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { RoundedBox, Sky, Stars } from "@react-three/drei";
import * as THREE from "three";
import { seatPosition, seatSide, type CabinLayout, type Seat } from "@/lib/seats/types";

/**
 * FLT-28 bonus: a low-poly cabin built from primitives. The camera flies (1.2 s) to the chosen
 * seat's eye height and looks at its window (or down the aisle from an aisle seat). Outside, a
 * sky, sun disc and soft cloud layer follow the sun position at the chosen point of the route.
 * The nose points along -z; the aircraft's right side (seat F) is +x.
 */

const SEAT_W = 0.5;
const AISLE_W = 0.55;
const PITCH = 0.82;
const EYE = 1.15;
const WINDOW_Y = 1.18;
const FLY_SECONDS = 1.2;

export interface SunView {
  /** Sun direction relative to the nose in degrees: negative = left, positive = right. */
  relative: number;
  /** Sun altitude above the horizon in degrees. */
  altitude: number;
}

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

/** Row 1 sits at the front (z = 0); later rows go aft, towards +z. */
const rowZ = (index: number) => index * PITCH;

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

function cloudTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  // Deterministic soft puffs.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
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
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  return texture;
}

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
      <planeGeometry args={[400, 400]} />
      <meshBasicMaterial map={texture} transparent opacity={sun.altitude < -6 ? 0.08 : 0.55} color={light.color} depthWrite={false} />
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
      {/* The sun disc itself, visible when above the horizon. */}
      {sun.altitude > -1 && (
        <mesh position={dir.clone().multiplyScalar(90)}>
          <sphereGeometry args={[2.2, 24, 24]} />
          <meshBasicMaterial color={sun.altitude < 8 ? "#ffb066" : "#fff6dc"} />
        </mesh>
      )}
      <Clouds sun={sun} />
    </>
  );
}

function Cabin({ layout, seats, selected, noWindowRows }: { layout: CabinLayout; seats: Seat[]; selected: Set<string>; noWindowRows: { left: Set<number>; right: Set<number> } }) {
  const xs = useMemo(() => columnX(layout), [layout]);
  const halfWidth = (xs[xs.length - 1] ?? 0) + SEAT_W / 2 + 0.2;
  const { front, back, length, mid: zMid } = cabinBounds(layout);
  const byId = useMemo(() => new Map(seats.map((s) => [s.id, s])), [seats]);

  const wall = (side: "left" | "right") => {
    const x = side === "left" ? -halfWidth : halfWidth;
    const blocked = side === "left" ? noWindowRows.left : noWindowRows.right;
    return layout.rows.map((row, i) => {
      const z = rowZ(i) - 0.1;
      const open = !blocked.has(row);
      return (
        <group key={`${side}-${row}`} position={[x, 0, z]}>
          {/* Below and above the window, then the posts either side of it. */}
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[0.08, 1.0, PITCH]} />
            <meshStandardMaterial color="#d9d2c6" />
          </mesh>
          <mesh position={[0, 1.75, 0]}>
            <boxGeometry args={[0.08, 0.9, PITCH]} />
            <meshStandardMaterial color="#e6dfd3" />
          </mesh>
          {open ? (
            <>
              <mesh position={[0, WINDOW_Y, -(PITCH / 2 - (PITCH - 0.3) / 4)]}>
                <boxGeometry args={[0.08, 0.3, (PITCH - 0.3) / 2]} />
                <meshStandardMaterial color="#e0d9cd" />
              </mesh>
              <mesh position={[0, WINDOW_Y, PITCH / 2 - (PITCH - 0.3) / 4]}>
                <boxGeometry args={[0.08, 0.3, (PITCH - 0.3) / 2]} />
                <meshStandardMaterial color="#e0d9cd" />
              </mesh>
              {/* Oval window frame. */}
              <mesh position={[side === "left" ? 0.05 : -0.05, WINDOW_Y, 0]} rotation={[0, Math.PI / 2, 0]} scale={[0.75, 1.05, 1]}>
                <torusGeometry args={[0.17, 0.025, 8, 28]} />
                <meshStandardMaterial color="#f4ede2" />
              </mesh>
            </>
          ) : (
            <mesh position={[0, WINDOW_Y, 0]}>
              <boxGeometry args={[0.08, 0.3, PITCH]} />
              <meshStandardMaterial color="#cfc7ba" />
            </mesh>
          )}
        </group>
      );
    });
  };

  return (
    <group>
      {/* Floor, aisle carpet and ceiling. */}
      <mesh position={[0, 0, zMid]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[halfWidth * 2, length]} />
        <meshStandardMaterial color="#3b3a44" />
      </mesh>
      {layout.aisleAfter.map((a) => (
        <mesh key={a} position={[(xs[a] + xs[a + 1]) / 2, 0.005, zMid]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[AISLE_W - 0.1, length]} />
          <meshStandardMaterial color="#5b3f37" />
        </mesh>
      ))}
      <mesh position={[0, 2.2, zMid]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[halfWidth * 2, length]} />
        <meshStandardMaterial color="#efe9df" side={THREE.DoubleSide} />
      </mesh>
      {wall("left")}
      {wall("right")}
      {/* Front bulkhead and rear wall close the cabin. */}
      {[front, back].map((z) => (
        <mesh key={z} position={[0, 1.1, z]}>
          <boxGeometry args={[halfWidth * 2 + 0.1, 2.2, 0.08]} />
          <meshStandardMaterial color="#e3dccf" />
        </mesh>
      ))}
      {/* Overhead bins along both sides. */}
      {(["left", "right"] as const).map((side) => (
        <mesh key={side} position={[(side === "left" ? -1 : 1) * (halfWidth - 0.3), 1.85, zMid]}>
          <boxGeometry args={[0.55, 0.4, length - 0.4]} />
          <meshStandardMaterial color="#f2ece2" />
        </mesh>
      ))}
      {/* Seats: cushion and backrest; colour shows taken / selected. */}
      {layout.rows.map((row, i) =>
        layout.columns.map((letter, c) => {
          const seat = byId.get(`${row}${letter}`);
          if (!seat) return null;
          const colour = selected.has(seat.id) ? "#d9a273" : seat.available ? "#2f4a6b" : "#4a4b52";
          return (
            <group key={seat.id} position={[xs[c], 0, rowZ(i)]}>
              <RoundedBox args={[SEAT_W - 0.06, 0.14, 0.46]} radius={0.04} position={[0, 0.45, 0]}>
                <meshStandardMaterial color={colour} />
              </RoundedBox>
              <RoundedBox args={[SEAT_W - 0.06, 0.72, 0.1]} radius={0.04} position={[0, 0.84, 0.24]} rotation={[0.12, 0, 0]}>
                <meshStandardMaterial color={colour} />
              </RoundedBox>
            </group>
          );
        }),
      )}
    </group>
  );
}

/** Eases the camera to a seat's eye point and view target over FLY_SECONDS. */
function CameraRig({ layout, seat }: { layout: CabinLayout; seat: Seat | null }) {
  const { camera } = useThree();
  const xs = useMemo(() => columnX(layout), [layout]);
  const halfWidth = (xs[xs.length - 1] ?? 0) + SEAT_W / 2 + 0.2;
  const flight = useRef({ t: 1, fromPos: new THREE.Vector3(), fromLook: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3() });
  const look = useRef(new THREE.Vector3(0, 1.1, -10));

  useEffect(() => {
    const target = new THREE.Vector3();
    const lookAt = new THREE.Vector3();
    if (!seat) {
      // Overview from the back of the cabin, looking forward.
      target.set(0, 1.65, cabinBounds(layout).back - 0.6);
      lookAt.set(0, 1.05, -6);
    } else {
      const c = layout.columns.indexOf(seat.letter);
      const r = layout.rows.indexOf(seat.row);
      const x = xs[c] ?? 0;
      const z = rowZ(Math.max(0, r));
      target.set(x, EYE, z + 0.05);
      const position = seatPosition(layout, seat.letter);
      const side = seatSide(layout, seat.letter) === "left" ? -1 : 1;
      if (position === "aisle") lookAt.set(x, 1.05, z - 8);
      else lookAt.set(side * (halfWidth + 1), WINDOW_Y, z - 0.25);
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
  const light = sunLight(sun.altitude);
  const dir = sunDirection(sun);
  const noWindowRows = useMemo(() => {
    const left = new Set<number>();
    const right = new Set<number>();
    for (const s of seats) {
      if (!s.flags.noWindow) continue;
      (seatSide(layout, s.letter) === "left" ? left : right).add(s.row);
    }
    return { left, right };
  }, [seats, layout]);
  return (
    <Canvas
      className="cabin-canvas"
      dpr={[1, 1.5]}
      camera={{ position: [0, 1.65, cabinBounds(layout).back - 0.6], fov: 62, near: 0.05, far: 6000 }}
      gl={{ antialias: true, powerPreference: "low-power" }}
      aria-label="3D preview of the cabin and the view from the selected seat"
      role="img"
    >
      <ambientLight intensity={light.ambient} />
      <directionalLight position={[dir.x * 20, Math.max(2, dir.y * 20), dir.z * 20]} intensity={light.intensity} color={light.color} />
      <pointLight position={[0, 2.0, rowZ(layout.rows.length / 2)]} intensity={0.6} distance={30} color="#fff1dc" />
      <Outside sun={sun} />
      <Cabin layout={layout} seats={seats} selected={new Set(selected)} noWindowRows={noWindowRows} />
      <CameraRig layout={layout} seat={focusSeat} />
    </Canvas>
  );
}
