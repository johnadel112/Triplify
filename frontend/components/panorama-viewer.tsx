"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/*
 * A 360° view: an equirectangular panorama (2:1) you stand inside and look
 * around. Plain WebGL, no library: one full-frame triangle whose fragment
 * shader turns each pixel into a view ray and looks that ray up in the
 * panorama, so the picture is drawn exactly, with no sphere mesh.
 *
 * Drag to look (with a little glide after letting go), wheel or pinch to
 * zoom, arrow keys when focused. Until it's touched it turns slowly by
 * itself (never under reduced motion). Draws only while something changes.
 * Until the panorama has loaded — or without WebGL — the card's own photo
 * stands in.
 */

const VERT = `
attribute vec2 p;
varying vec2 v;
void main() { v = p; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
varying vec2 v;
uniform sampler2D pano;
uniform float yaw, pitch, tanHalf, aspect, mirror;
const float PI = 3.14159265359;
void main() {
  vec3 d = normalize(vec3(v.x * tanHalf * aspect, v.y * tanHalf, -1.0));
  float cp = cos(pitch), sp = sin(pitch);
  d = vec3(d.x, d.y * cp + d.z * sp, -d.y * sp + d.z * cp);   // look up/down
  float cy = cos(yaw), sy = sin(yaw);
  d = vec3(d.x * cy - d.z * sy, d.y, d.x * sy + d.z * cy);    // turn
  float u = atan(d.x, -d.z) / (2.0 * PI) + 0.5;
  u = mix(u, 1.0 - u, mirror);                                // left-right flip
  float w = acos(clamp(d.y, -1.0, 1.0)) / PI;
  gl_FragColor = texture2D(pano, vec2(u, w));
}`;

/** A clickable point pinned to the panorama (u, v: 0..1 across and down the image). */
export interface PanoMarker {
  id: string;
  u: number;
  v: number;
  /** Diameter in CSS pixels at the default zoom. */
  size: number;
  label: string;
  className?: string;
}

const FOV_MIN = 40;
const FOV_MAX = 95;
const PITCH_MAX = 1.35; // rad, short of straight up/down

export function PanoramaViewer({
  src,
  poster,
  label,
  startYaw = 0,
  startPitch = 0,
  mirror = false,
  autoTurn = true,
  markers,
  onMarker,
  markersLabel,
}: {
  src: string;
  poster: string;
  label: string;
  /** Initial heading in degrees (0 = the panorama's centre). */
  startYaw?: number;
  /** Initial look up (+) or down (−), in degrees. */
  startPitch?: number;
  /** Show the panorama left-right mirrored (e.g. the other side of a cabin). */
  mirror?: boolean;
  /** Turn slowly by itself until touched. */
  autoTurn?: boolean;
  /** Points to pin on the picture; they follow it as it turns and zooms. */
  markers?: PanoMarker[];
  onMarker?(id: string): void;
  /** Accessible name for the group of markers. */
  markersLabel?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const markersRef = useRef<PanoMarker[]>(markers ?? []);
  const markerEls = useRef(new Map<string, HTMLButtonElement>());
  const redrawRef = useRef<() => void>(() => {});
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [touched, setTouched] = useState(false);

  // New or changed markers: keep them for the draw loop and place them now.
  useEffect(() => {
    markersRef.current = markers ?? [];
    redrawRef.current();
  }, [markers]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      setState("failed");
      return;
    }
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setState("failed");
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uYaw = gl.getUniformLocation(prog, "yaw");
    const uPitch = gl.getUniformLocation(prog, "pitch");
    const uTan = gl.getUniformLocation(prog, "tanHalf");
    const uAspect = gl.getUniformLocation(prog, "aspect");
    gl.uniform1f(gl.getUniformLocation(prog, "mirror"), mirror ? 1 : 0);

    let yaw = (startYaw * Math.PI) / 180;
    let pitch = (-startPitch * Math.PI) / 180; // the shader looks up for negative pitch
    let fov = 75;
    let vYaw = 0; // glide after a drag, rad/s
    let vPitch = 0;
    let auto = autoTurn && !reduced;
    let loaded = false;
    let raf = 0;
    let last = 0;
    let texture: WebGLTexture | null = null;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    /* Pin each marker over its point of the picture: the shader's view ray
       run backwards (picture direction -> turn -> tilt -> screen). */
    const DEFAULT_TAN = Math.tan((75 * Math.PI) / 180 / 2);
    const placeMarkers = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const tanHalf = Math.tan((fov * Math.PI) / 180 / 2);
      const aspect = w / Math.max(1, h);
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const zoom = DEFAULT_TAN / tanHalf;
      for (const m of markersRef.current) {
        const el = markerEls.current.get(m.id);
        if (!el) continue;
        const u = mirror ? 1 - m.u : m.u;
        const theta = (u - 0.5) * 2 * Math.PI;
        const r = Math.sin(m.v * Math.PI);
        const X = r * Math.sin(theta), Y = Math.cos(m.v * Math.PI), Z = -r * Math.cos(theta);
        const x1 = X * cy + Z * sy;
        const z1 = -X * sy + Z * cy;
        const y2 = Y * cp - z1 * sp;
        const z2 = Y * sp + z1 * cp;
        const nx = x1 / -z2 / (tanHalf * aspect);
        const ny = y2 / -z2 / tanHalf;
        const shown = loaded && z2 < -0.05 && Math.abs(nx) < 1.05 && Math.abs(ny) < 1.05;
        el.style.visibility = shown ? "visible" : "hidden";
        if (!shown) continue;
        const px = ((nx + 1) / 2) * w;
        const py = ((1 - ny) / 2) * h;
        const size = Math.max(10, Math.min(48, m.size * zoom));
        el.style.width = el.style.height = `${size}px`;
        el.style.transform = `translate(${px - size / 2}px, ${py - size / 2}px)`;
      }
    };

    const draw = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      if (!dragging) {
        yaw += vYaw * dt;
        pitch += vPitch * dt;
        const damp = Math.pow(0.04, dt); // glide out over ~a second
        vYaw *= damp;
        vPitch *= damp;
        if (Math.abs(vYaw) < 0.002) vYaw = 0;
        if (Math.abs(vPitch) < 0.002) vPitch = 0;
        if (auto) yaw += 0.05 * dt;
      }
      pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch));
      resize();
      gl.uniform1f(uYaw, yaw);
      gl.uniform1f(uPitch, pitch);
      gl.uniform1f(uTan, Math.tan((fov * Math.PI) / 180 / 2));
      gl.uniform1f(uAspect, canvas.width / canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      placeMarkers();
      if (auto || dragging || vYaw || vPitch) raf = requestAnimationFrame(draw);
      else last = 0;
    };
    const wake = () => {
      if (loaded && !raf) raf = requestAnimationFrame(draw);
    };
    redrawRef.current = wake;
    const engage = () => {
      if (auto) {
        auto = false;
        setTouched(true);
      }
    };

    // The panorama.
    const img = document.createElement("img");
    img.decoding = "async";
    img.onload = () => {
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      // Wrap round the seam horizontally. No mipmaps: at these zooms a
      // 4096-wide panorama is close to one texel per pixel, and mipmaps
      // would leave a visible line where the seam's lookup jumps.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      loaded = true;
      setState("ready");
      wake();
    };
    img.onerror = () => setState("failed");
    img.src = src;

    // Looking around.
    let dragging = false;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let lastMove = 0;
    const perPixel = () =>
      (fov * Math.PI) / 180 / Math.max(1, canvas.clientHeight);
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragging = true;
      vYaw = vPitch = 0;
      lastMove = performance.now();
      engage();
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      wake();
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const now = performance.now();
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch)
          fov = Math.max(FOV_MIN, Math.min(FOV_MAX, fov * (pinch / d)));
        pinch = d;
      } else {
        const k = perPixel();
        yaw -= dx * k;
        pitch += dy * k;
        const dts = Math.max(0.008, (now - lastMove) / 1000);
        vYaw = (-dx * k) / dts;
        vPitch = (dy * k) / dts;
      }
      lastMove = now;
      wake();
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (pointers.size === 0) {
        dragging = false;
        // A pause before letting go means no glide.
        if (performance.now() - lastMove > 80) vYaw = vPitch = 0;
        const cap = 3;
        vYaw = Math.max(-cap, Math.min(cap, vYaw));
        vPitch = Math.max(-cap, Math.min(cap, vPitch));
      }
      wake();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      engage();
      fov = Math.max(
        FOV_MIN,
        Math.min(FOV_MAX, fov * Math.exp(e.deltaY * 0.0012)),
      );
      wake();
    };
    const onKey = (e: KeyboardEvent) => {
      const step = 0.12;
      if (e.key === "ArrowLeft") yaw -= step;
      else if (e.key === "ArrowRight") yaw += step;
      else if (e.key === "ArrowUp") pitch += step;
      else if (e.key === "ArrowDown") pitch -= step;
      else if (e.key === "+" || e.key === "=") fov = Math.max(FOV_MIN, fov - 6);
      else if (e.key === "-") fov = Math.min(FOV_MAX, fov + 6);
      else return;
      e.preventDefault();
      engage();
      wake();
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("keydown", onKey);
    const ro = new ResizeObserver(wake);
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKey);
      img.onload = img.onerror = null;
      // Free what this run made; never "lose" the context itself, since
      // React may mount this again on the same canvas (it does in dev).
      if (texture) gl.deleteTexture(texture);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, [src, startYaw, startPitch, mirror, autoTurn]);

  return (
    <div className="pano" data-state={state}>
      <Image
        className="pano-poster"
        src={poster}
        alt=""
        fill
        sizes="(max-width: 800px) 92vw, 720px"
      />
      <canvas
        ref={canvasRef}
        className="pano-canvas"
        tabIndex={state === "ready" ? 0 : -1}
        role="img"
        aria-roledescription="360° view"
        aria-label={`${label}. Drag, or use the arrow keys, to look around.`}
      />
      {state === "loading" && (
        <span className="pano-note">Loading 360° view…</span>
      )}
      {state === "ready" && (
        <span
          className={touched ? "pano-hint pano-hint--gone" : "pano-hint"}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M3 12a9 4 0 0 0 18 0" />
            <path d="M3 12a9 4 0 0 1 18 0" strokeDasharray="2 3" />
            <path d="m18.5 9.5 2.5 2.5-2.5 2.5" />
          </svg>
          Drag to look around
        </span>
      )}
      {markers && markers.length > 0 && (
        <div
          className="pano-markers"
          role="group"
          aria-label={markersLabel ?? "Points in the picture"}
          data-ready={state === "ready" ? "" : undefined}
        >
          {markers.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pano-marker${m.className ? ` ${m.className}` : ""}`}
              aria-label={m.label}
              title={m.label}
              tabIndex={-1}
              ref={(el) => {
                if (el) markerEls.current.set(m.id, el);
                else markerEls.current.delete(m.id);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onMarker?.(m.id)}
            />
          ))}
        </div>
      )}
      <span className="pano-badge" aria-hidden="true">
        360°
      </span>
    </div>
  );
}
