/*
 * A hero that is one continuous camera move, driven by the scroll: inside a
 * private jet's cabin, towards the big round window, through the glass into
 * cloud, out to the aircraft and back until it is small in a wide sky.
 *
 * The film never plays. The scroll picks a frame of the 24 fps source and
 * the decoder is asked for it once per new frame. Titles come out of focus
 * like film titles; "Distance changes everything." rises from behind the
 * fuselage, clipped along the aircraft's measured top edge. At the end the
 * frame lets go of the screen's edges and becomes a picture on the page.
 * Narrow screens get their own cut of the film, and the crop follows the
 * action. Sound is off until asked for, then mixed from filtered noise in
 * the browser, following where the camera is. Under reduced motion the
 * film is two held frames.
 *
 * Fonts: Hanken Grotesk and Instrument Serif italic.
 */

import { Fragment, useEffect, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import { ArrowDown, Volume2, VolumeX, type LucideIcon } from "lucide-react";

const BASE = "https://systra.tools/templates/private-charter";

/* One requestAnimationFrame loop for the whole page.

   Every animated part (the film, each section) registers a scene. A scene
   is only ticked while an IntersectionObserver says it is near the
   viewport. Each tick reads all geometry first and only then writes, so
   no write ever forces a layout for the next read. When no scene asks for
   another frame the loop sleeps until the page scrolls, resizes or a scene
   kicks it. */

type Scene = {
  /** Read geometry. Called for every active scene before any write. */
  read?: () => void;
  /** Write styles. Return true to be called again next frame. */
  write: (now: number, dt: number) => boolean;
  /** Told when the scene comes near the viewport or leaves it. */
  onActive?: (active: boolean) => void;
};

type Entry = { scene: Scene; active: boolean };

const entries = new Set<Entry>();

let raf = 0;

let last = 0;

let listening = false;

function tick(now: number) {
  raf = 0;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  let again = false;
  for (const e of entries) if (e.active) e.scene.read?.();
  for (const e of entries) if (e.active && e.scene.write(now, dt)) again = true;
  if (again) raf = requestAnimationFrame(tick);
  else last = 0;
}

function wake() {
  if (raf) return;
  for (const e of entries) {
    if (e.active) {
      raf = requestAnimationFrame(tick);
      return;
    }
  }
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", wake);
}

/** Registers a scene, active while `el` is within `margin` of the viewport. */
function addScene(el: Element, scene: Scene, margin = "50% 0px"): () => void {
  listen();
  const entry: Entry = { scene, active: false };
  entries.add(entry);
  const io = new IntersectionObserver(
    ([e]) => {
      entry.active = !!e?.isIntersecting;
      scene.onActive?.(entry.active);
      if (entry.active) wake();
    },
    { rootMargin: margin },
  );
  io.observe(el);
  return () => {
    io.disconnect();
    entries.delete(entry);
  };
}

/* Style writes only when the value changes. */
const cache = new WeakMap<HTMLElement | SVGElement, Record<string, string>>();

function put(el: HTMLElement | SVGElement, prop: string, value: string) {
  let c = cache.get(el);
  if (!c) cache.set(el, (c = {}));
  if (c[prop] === value) return;
  c[prop] = value;
  el.style.setProperty(prop, value);
}

/* Time-based smoothing: the same feel at 60 Hz and 120 Hz. */
function follow(current: number, target: number, dt: number, tau: number) {
  const next = current + (target - current) * (1 - Math.exp(-dt / tau));
  return Math.abs(target - next) < 2e-5 ? target : next;
}

/* Static film grain: generated once, one texel per device pixel, never
   animated. Plain alpha (no blend mode), so the compositor only stacks it
   over the video layer and nothing is repainted per frame. */
function grainTile(size = 128, strength = 9): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = Math.random() * strength; // 9: ≤ 3.5 %, ~1.8 % on average
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/* Top edge of the aircraft in the film, measured frame by frame from the
   source (scripted edge scan against the sky, 3-column median). Used to
   clip "Distance changes everything." so it rises from behind the
   fuselage. Values are fractions of the frame (0 = top). */

const SIL_X = [
  0.3, 0.325, 0.35, 0.375, 0.4, 0.425, 0.45, 0.475, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625, 0.65,
  0.675, 0.7, 0.725, 0.75, 0.775, 0.8, 0.825, 0.85, 0.875, 0.9, 0.925, 0.95,
];

const SIL_T0 = 11.25;

const SIL_DT = 0.125;

const SIL_Y: number[][] = [
  [
    0.315, 0.307, 0.304, 0.304, 0.311, 0.322, 0.322, 0.322, 0.319, 0.315, 0.315, 0.311, 0.311,
    0.307, 0.304, 0.304, 0.3, 0.3, 0.289, 0.289, 0.289, 0.289, 0.285, 0.278, 0.278, 0.281, 0.281,
  ], // 11.250 s
  [
    0.33, 0.322, 0.322, 0.322, 0.337, 0.337, 0.337, 0.333, 0.33, 0.33, 0.326, 0.322, 0.322, 0.319,
    0.315, 0.311, 0.311, 0.304, 0.304, 0.304, 0.296, 0.296, 0.296, 0.296, 0.296, 0.293, 0.293,
  ], // 11.375 s
  [
    0.341, 0.333, 0.333, 0.333, 0.348, 0.348, 0.344, 0.341, 0.341, 0.337, 0.333, 0.333, 0.33, 0.326,
    0.326, 0.319, 0.315, 0.315, 0.311, 0.311, 0.307, 0.307, 0.307, 0.304, 0.304, 0.304, 0.304,
  ], // 11.500 s
  [
    0.352, 0.344, 0.344, 0.344, 0.356, 0.356, 0.356, 0.352, 0.348, 0.348, 0.344, 0.341, 0.337,
    0.333, 0.326, 0.33, 0.326, 0.326, 0.322, 0.319, 0.319, 0.319, 0.315, 0.315, 0.319, 0.322, 0.333,
  ], // 11.625 s
  [
    0.367, 0.359, 0.356, 0.356, 0.367, 0.367, 0.363, 0.363, 0.359, 0.356, 0.352, 0.348, 0.348,
    0.344, 0.341, 0.337, 0.337, 0.333, 0.333, 0.33, 0.33, 0.33, 0.33, 0.333, 0.344, 0.363, 0.389,
  ], // 11.750 s
  [
    0.378, 0.367, 0.367, 0.367, 0.378, 0.378, 0.374, 0.37, 0.367, 0.363, 0.363, 0.359, 0.348, 0.348,
    0.348, 0.344, 0.341, 0.341, 0.341, 0.337, 0.337, 0.341, 0.348, 0.363, 0.389, 0.426, 0.441,
  ], // 11.875 s
  [
    0.389, 0.378, 0.378, 0.381, 0.385, 0.385, 0.381, 0.378, 0.374, 0.374, 0.37, 0.363, 0.363, 0.363,
    0.359, 0.356, 0.352, 0.348, 0.348, 0.348, 0.352, 0.363, 0.381, 0.411, 0.437, 0.459, 0.493,
  ], // 12.000 s
  [
    0.4, 0.389, 0.385, 0.385, 0.393, 0.393, 0.389, 0.385, 0.385, 0.381, 0.378, 0.374, 0.367, 0.367,
    0.363, 0.363, 0.359, 0.359, 0.359, 0.363, 0.37, 0.396, 0.426, 0.448, 0.481, 0.663, 0.685,
  ], // 12.125 s
  [
    0.411, 0.4, 0.393, 0.393, 0.4, 0.4, 0.396, 0.393, 0.389, 0.385, 0.381, 0.378, 0.378, 0.374,
    0.37, 0.37, 0.367, 0.367, 0.374, 0.378, 0.404, 0.441, 0.456, 0.481, 0.67, 0.67, 0.696,
  ], // 12.250 s
  [
    0.419, 0.411, 0.404, 0.404, 0.411, 0.411, 0.407, 0.404, 0.4, 0.396, 0.385, 0.381, 0.385, 0.381,
    0.381, 0.378, 0.378, 0.378, 0.389, 0.415, 0.444, 0.47, 0.507, 0.681, 0.681, 0.681, 0.681,
  ], // 12.375 s
  [
    0.426, 0.422, 0.411, 0.411, 0.415, 0.415, 0.411, 0.411, 0.407, 0.404, 0.4, 0.393, 0.393, 0.389,
    0.389, 0.389, 0.389, 0.393, 0.411, 0.452, 0.467, 0.504, 0.67, 0.689, 0.689, 0.689, 0.704,
  ], // 12.500 s
  [
    0.43, 0.43, 0.419, 0.419, 0.422, 0.422, 0.419, 0.415, 0.411, 0.407, 0.407, 0.404, 0.396, 0.396,
    0.393, 0.393, 0.396, 0.407, 0.437, 0.463, 0.5, 0.674, 0.693, 0.693, 0.7, 0.7, 0.7,
  ], // 12.625 s
  [
    0.437, 0.43, 0.426, 0.426, 0.426, 0.426, 0.426, 0.422, 0.419, 0.415, 0.411, 0.407, 0.404, 0.404,
    0.4, 0.4, 0.404, 0.426, 0.459, 0.485, 0.704, 0.707, 0.707, 0.707, 0.707, 0.707, 0.707,
  ], // 12.750 s
  [
    0.441, 0.437, 0.433, 0.43, 0.43, 0.43, 0.43, 0.426, 0.422, 0.419, 0.415, 0.407, 0.407, 0.407,
    0.407, 0.407, 0.419, 0.448, 0.474, 0.504, 0.711, 0.715, 0.711, 0.711, 0.711, 0.711, 0.715,
  ], // 12.875 s
  [
    0.441, 0.441, 0.441, 0.433, 0.433, 0.433, 0.433, 0.43, 0.426, 0.419, 0.419, 0.419, 0.415, 0.411,
    0.411, 0.415, 0.433, 0.463, 0.489, 0.693, 0.711, 0.711, 0.711, 0.715, 0.715, 0.719, 0.719,
  ], // 13.000 s
  [
    0.444, 0.444, 0.444, 0.437, 0.437, 0.437, 0.437, 0.433, 0.43, 0.419, 0.419, 0.419, 0.419, 0.415,
    0.415, 0.422, 0.448, 0.478, 0.507, 0.696, 0.711, 0.722, 0.722, 0.722, 0.722, 0.722, 0.722,
  ], // 13.125 s
  [
    0.444, 0.444, 0.444, 0.441, 0.441, 0.441, 0.437, 0.433, 0.433, 0.422, 0.419, 0.419, 0.419,
    0.419, 0.419, 0.43, 0.463, 0.489, 0.7, 0.715, 0.726, 0.73, 0.73, 0.73, 0.726, 0.726, 0.726,
  ], // 13.250 s
  [
    0.448, 0.448, 0.448, 0.441, 0.441, 0.441, 0.441, 0.437, 0.433, 0.426, 0.426, 0.426, 0.422,
    0.422, 0.422, 0.444, 0.474, 0.704, 0.719, 0.719, 0.73, 0.73, 0.733, 0.711, 0.73, 0.73, 0.73,
  ], // 13.375 s
  [
    0.378, 0.378, 0.444, 0.444, 0.444, 0.441, 0.441, 0.437, 0.433, 0.43, 0.426, 0.426, 0.422, 0.422,
    0.43, 0.456, 0.485, 0.707, 0.707, 0.707, 0.73, 0.73, 0.733, 0.726, 0.73, 0.73, 0.733,
  ], // 13.500 s
  [
    0.363, 0.363, 0.448, 0.448, 0.448, 0.444, 0.444, 0.441, 0.437, 0.433, 0.43, 0.426, 0.426, 0.426,
    0.433, 0.467, 0.496, 0.719, 0.719, 0.719, 0.715, 0.726, 0.726, 0.726, 0.73, 0.73, 0.733,
  ], // 13.625 s
  [
    0.367, 0.367, 0.448, 0.448, 0.448, 0.444, 0.444, 0.441, 0.437, 0.433, 0.433, 0.43, 0.426, 0.426,
    0.444, 0.474, 0.722, 0.722, 0.719, 0.719, 0.711, 0.73, 0.73, 0.73, 0.737, 0.737, 0.737,
  ], // 13.750 s
  [
    0.367, 0.367, 0.452, 0.452, 0.448, 0.444, 0.444, 0.441, 0.437, 0.437, 0.433, 0.43, 0.43, 0.43,
    0.452, 0.481, 0.722, 0.722, 0.719, 0.719, 0.711, 0.733, 0.733, 0.733, 0.737, 0.737, 0.737,
  ], // 13.875 s
  [
    0.37, 0.37, 0.452, 0.452, 0.448, 0.444, 0.444, 0.444, 0.441, 0.437, 0.433, 0.43, 0.43, 0.433,
    0.459, 0.489, 0.722, 0.722, 0.719, 0.719, 0.719, 0.726, 0.741, 0.741, 0.741, 0.737, 0.741,
  ], // 14.000 s
  [
    0.37, 0.37, 0.452, 0.452, 0.452, 0.448, 0.448, 0.444, 0.441, 0.437, 0.433, 0.433, 0.433, 0.437,
    0.467, 0.715, 0.722, 0.722, 0.715, 0.715, 0.715, 0.726, 0.737, 0.737, 0.726, 0.726, 0.737,
  ], // 14.125 s
  [
    0.374, 0.374, 0.452, 0.452, 0.452, 0.448, 0.448, 0.444, 0.441, 0.437, 0.433, 0.433, 0.433,
    0.444, 0.474, 0.715, 0.715, 0.715, 0.715, 0.715, 0.715, 0.719, 0.737, 0.737, 0.726, 0.726,
    0.737,
  ], // 14.250 s
  [
    0.374, 0.374, 0.456, 0.456, 0.452, 0.448, 0.448, 0.444, 0.441, 0.437, 0.437, 0.433, 0.433,
    0.452, 0.485, 0.707, 0.726, 0.726, 0.715, 0.715, 0.73, 0.73, 0.722, 0.722, 0.722, 0.726, 0.741,
  ], // 14.375 s
  [
    0.378, 0.378, 0.381, 0.448, 0.452, 0.448, 0.448, 0.448, 0.444, 0.441, 0.437, 0.437, 0.437,
    0.463, 0.493, 0.7, 0.73, 0.733, 0.73, 0.73, 0.73, 0.741, 0.741, 0.744, 0.722, 0.741, 0.741,
  ], // 14.500 s
  [
    0.378, 0.378, 0.452, 0.452, 0.452, 0.452, 0.452, 0.448, 0.444, 0.441, 0.437, 0.437, 0.441,
    0.467, 0.696, 0.707, 0.715, 0.73, 0.715, 0.73, 0.73, 0.741, 0.741, 0.722, 0.719, 0.719, 0.737,
  ], // 14.625 s
  [
    0.381, 0.381, 0.452, 0.452, 0.452, 0.452, 0.452, 0.448, 0.444, 0.441, 0.437, 0.437, 0.444,
    0.474, 0.685, 0.696, 0.715, 0.73, 0.715, 0.73, 0.73, 0.741, 0.741, 0.737, 0.722, 0.722, 0.737,
  ], // 14.750 s
];

/** Top edge (frame fraction) at source time t for every SIL_X column. */
function silhouetteAt(t: number, out: number[] = []): number[] {
  const f = Math.min(SIL_Y.length - 1, Math.max(0, (t - SIL_T0) / SIL_DT));
  const i = Math.min(SIL_Y.length - 2, Math.floor(f));
  const k = f - i;
  const a = SIL_Y[i];
  const b = SIL_Y[i + 1];
  for (let j = 0; j < SIL_X.length; j++) out[j] = a[j] + (b[j] - a[j]) * k;
  return out;
}

/* The film and how the scroll drives it.

   1600 x 900 here (1920 x 1080 at the source), H.264, 24 fps, 367 frames, 15.29 s. What is actually in it
   (checked frame by frame):

     0.00 – 3.00   cabin, seat and round windows, very slow drift forward
     3.00 – 5.75   push towards the big window, gathering pace
     5.75 – 7.30   through the glass: the frame slides away, cloud fills it
     7.30 – 8.55   whiteout, nothing but cloud
     8.55 – 10.40  the wing and engine come out of the cloud, very close
    10.40 – 11.20  breaks clear, still very close
    11.20 – 14.30  the long pull-back, aircraft shrinking
    14.30 – 15.29  the wide frame, a small aircraft and a lot of sky

   There is no exterior cold open in this file; it starts in the cabin. */

const FPS = 24;

/* Held a frame short of the end: seeking onto the very last frame fires
   `ended` in some browsers and they then show frame 0. */
const LAST_FRAME = 365;

const HOLD_TIME = (LAST_FRAME + 0.5) / FPS; // 15.229 s

/* Scroll progress (0..1) → source seconds. The points are joined by a
   monotone cubic, so speed changes are curves, never corners, and the film
   can never run backwards while the page goes forwards. */
const DRIVE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0], //   cold open, first frame, title standing
  [0.05, 0.3], //  the title lifts as the cabin starts to drift
  [0.18, 2.85], // cabin, calm
  [0.275, 5.7], // window approach, gathering pace
  [0.335, 7.3], // through the glass into cloud
  [0.375, 8.55], // whiteout
  [0.44, 10.35], // the aircraft comes out of the cloud, very close
  [0.5, 11.2], //  clear, still very close
  [0.64, 12.7], // the long pull-back …
  [0.78, 14.1], // … sky taking over
  [0.88, 15.0], // the wide frame, slowing
  [0.94, 15.18], // almost still
  [1.0, HOLD_TIME], // held
];

/* Text beats, in scroll progress. `in` is the entrance, `out` the exit
   (always about 1.5× the entrance). Long stretches have no text at all. */
type BeatId = "cold" | "inside" | "distance" | "final";

type Beat = {
  in: readonly [number, number];
  out?: readonly [number, number];
  /** Lines marked data-rise come up from behind the aircraft (clipped). */
  rise?: boolean;
  /** For a rising beat: when its other lines (the label) fade in. */
  after?: readonly [number, number];
};

const BEATS: Record<BeatId, Beat> = {
  // On screen from load (time-based intro); leaves as the cabin starts moving.
  cold: { in: [-1, 0], out: [0.028, 0.075] },
  // A small label once inside, then nothing.
  inside: { in: [0.095, 0.125], out: [0.158, 0.203] },
  // No text from 0.203 to 0.548: window, cloud and the reveal carry it.
  // Then the words come up from behind the fuselage as the camera pulls
  // away (t ≈ 11.7–12.6 s), the label follows once they stand.
  distance: { in: [0.548, 0.632], rise: true, after: [0.612, 0.65], out: [0.73, 0.795] },
  // From the widest frame to the end.
  final: { in: [0.83, 0.905] },
};

/* Word and letter stagger inside a line, in progress units. */
const WORD_STAGGER = 0.0055;

const CHAR_STAGGER = 0.0011;

/* The rise: each line starts this far below its place (fraction of the
   film's height) and lines follow each other by `stagger` progress. */
const RISE = { depth: 0.32, stagger: 0.011 };

/* Delay between lines of one block, in progress units. */
const STAGGER = 0.0085;

/* The final frame keeps easing back by a hair so it never looks frozen:
   the film sits 1.8 % large throughout and settles to 1.0 over the hold,
   which continues the pull-back instead of reversing it. */
const SETTLE_SCALE = 0.018;

const SETTLE_RANGE: readonly [number, number] = [0.8, 1.0];

/* Narrow (portrait) screens see about a quarter of the frame's width, so
   the crop follows the action: the window first, then the aircraft. Source
   seconds → horizontal focus in the frame (0 = left edge, 1 = right). */
const FOCUS_X: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.7],
  [1.5, 0.68],
  [3.0, 0.63],
  [4.5, 0.57],
  [5.75, 0.52],
  [7.3, 0.5],
  [9.0, 0.5],
  [10.4, 0.47],
  [11.5, 0.5],
  [13.25, 0.51],
  /* The wide frame: a phone cannot hold the whole aircraft, so it keeps
     the nose and the sky ahead of it, not the tail. */
  [15.3, 0.53],
];

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);

const smooth = (u: number) => u * u * (3 - 2 * u);

/* Monotone cubic Hermite interpolation (Fritsch–Carlson). */
function monotoneCurve(
  points: ReadonlyArray<readonly [number, number]>,
  endSlopeZero = false,
): (x: number) => number {
  const n = points.length;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = new Array(n);
  m[0] = d[0];
  m[n - 1] = endSlopeZero ? 0 : d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

/* Piecewise-linear lookup, for sound levels. */
function linearCurve(points: ReadonlyArray<readonly [number, number]>) {
  return (x: number) => {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[i + 1];
      if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
    return points[points.length - 1][1];
  };
}

const driveTime = monotoneCurve(DRIVE, true);

const focusX = monotoneCurve(FOCUS_X);

/* Triplify — sound.

   Four looping layers, mixed from where the camera is in the film (source
   seconds), so the sound describes space and distance rather than scoring
   anything. No music, no hits.

     cabin        low cabin hum with the engines muffled through the hull
     windowAir    air at the glass; swells as the camera reaches the window
                  and is the "pressure" moment through the cloud
     wind         wide open-air wind outside
     engine       the aircraft's engine: muffled inside, close when it comes
                  out of the cloud, then further and duller as it pulls away
                  (distance = level down + high frequencies gone)

   Every layer is a quiet synthesised stand-in (filtered noise) unless a
   recording is named in SOUND_FILES. Nothing is built or fetched until the
   visitor switches sound on. A recording that is missing or does not decode
   falls back to the stand-in. */

type LayerId = "cabin" | "windowAir" | "wind" | "engine";

/* Recordings for the layers, looped. Leave a layer at null for its
   stand-in. */
const SOUND_FILES: Record<LayerId, string | null> = {
  cabin: null,
  windowAir: null,
  wind: null,
  engine: null,
};

const MASTER = 0.6;

/* Levels against source time (seconds). */
const MIX = {
  cabin: linearCurve([
    [0, 0.9],
    [4.5, 0.9],
    [6.4, 0.5],
    [7.5, 0.12],
    [8.5, 0],
  ]),
  windowAir: linearCurve([
    [0, 0],
    [2.8, 0.04],
    [5.0, 0.3],
    [6.5, 0.75],
    [7.5, 1],
    [8.5, 0.75],
    [10.4, 0.25],
    [12, 0.12],
    [15.3, 0.08],
  ]),
  wind: linearCurve([
    [0, 0],
    [6.6, 0],
    [7.6, 0.3],
    [9.0, 0.7],
    [11, 0.85],
    [15.3, 0.95],
  ]),
  engine: linearCurve([
    [0, 0.22],
    [5.5, 0.22],
    [7.3, 0.12],
    [8.6, 0.45],
    [10.4, 1],
    [11.2, 0.95],
    [13, 0.6],
    [15.3, 0.32],
  ]),
};

/* Engine low-pass (Hz): through the hull, then close, then far. */
const ENGINE_TONE = linearCurve([
  [0, 320],
  [5.5, 420],
  [7.3, 600],
  [8.6, 2500],
  [10.4, 7000],
  [11.2, 6000],
  [13, 2400],
  [15.3, 1100],
]);

/* Low-pass on everything outside (Hz): the cloud closes it down briefly. */
const PRESSURE = linearCurve([
  [0, 16000],
  [7.0, 16000],
  [7.6, 1100],
  [8.4, 800],
  [9.2, 5000],
  [10.0, 16000],
]);

type Layer = {
  gain: GainNode;
  source?: AudioBufferSourceNode;
  synth?: boolean;
};

class AirSound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private outside!: BiquadFilterNode;
  private engineTone!: BiquadFilterNode;
  private layers = {} as Record<LayerId, Layer>;
  private last = new Map<AudioParam, number>();
  private on = false;
  private audible = true;
  private t = 0;
  private suspendTimer = 0;

  get enabled() {
    return this.on;
  }

  /** Call from a click/tap handler (iOS needs the gesture). */
  async enable(t = this.t) {
    this.t = t;
    this.on = true;
    window.clearTimeout(this.suspendTimer);
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    this.update(t);
    this.applyMaster(0.9);
    if (ctx.state !== "running") await ctx.resume().catch(() => {});
  }

  disable() {
    this.on = false;
    this.applyMaster(0.18);
    window.clearTimeout(this.suspendTimer);
    this.suspendTimer = window.setTimeout(() => {
      if (!this.on) this.ctx?.suspend().catch(() => {});
    }, 900);
  }

  /** Off-screen or hidden tab: fade out without forgetting the switch. */
  setAudible(audible: boolean) {
    if (this.audible === audible) return;
    this.audible = audible;
    if (!this.ctx) return;
    if (audible && this.on) this.ctx.resume().catch(() => {});
    this.applyMaster(audible ? 0.6 : 0.15);
  }

  /** Source time of the frame on screen. Cheap; call every frame. */
  update(t: number) {
    this.t = t;
    if (!this.ctx || !this.on) return;
    for (const id of Object.keys(MIX) as LayerId[]) this.set(this.layers[id].gain.gain, MIX[id](t));
    this.set(this.engineTone.frequency, ENGINE_TONE(t), 0.2);
    this.set(this.outside.frequency, PRESSURE(t), 0.1);
  }

  dispose() {
    window.clearTimeout(this.suspendTimer);
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  private build() {
    const AC: typeof AudioContext =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    this.outside = ctx.createBiquadFilter();
    this.outside.type = "lowpass";
    this.outside.Q.value = 0.5;
    this.outside.frequency.value = PRESSURE(this.t);
    this.outside.connect(this.master);

    this.engineTone = ctx.createBiquadFilter();
    this.engineTone.type = "lowpass";
    this.engineTone.Q.value = 0.4;
    this.engineTone.frequency.value = ENGINE_TONE(this.t);
    this.engineTone.connect(this.outside);

    const route: Record<LayerId, AudioNode> = {
      cabin: this.master,
      windowAir: this.outside,
      wind: this.outside,
      engine: this.engineTone,
    };
    for (const id of Object.keys(MIX) as LayerId[]) {
      const gain = ctx.createGain();
      gain.gain.value = MIX[id](this.t);
      gain.connect(route[id]);
      this.layers[id] = { gain };
      void this.load(id);
    }
  }

  private async load(id: LayerId) {
    const ctx = this.ctx!;
    let buffer: AudioBuffer | null = null;
    const file = SOUND_FILES[id];
    if (file)
      try {
        const res = await fetch(file);
        const type = res.headers.get("content-type") ?? "";
        // A dev server answers a missing file with its HTML page and a 200.
        if (res.ok && !type.includes("text/html")) {
          buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        }
      } catch {
        buffer = null;
      }
    if (!this.ctx) return;
    const layer = this.layers[id];
    let input: AudioNode = layer.gain;
    if (!buffer) {
      const stand = synthStandIn(ctx, id);
      buffer = stand.buffer;
      input = stand.chain(layer.gain);
      layer.synth = true;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(input);
    // Different start offsets so the loops never line up.
    src.start(0, Math.random() * Math.max(0, buffer.duration - 0.1));
    layer.source = src;
  }

  private applyMaster(tau: number) {
    if (!this.ctx) return;
    const target = this.on && this.audible ? MASTER : 0;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, tau);
  }

  private set(param: AudioParam, value: number, tau = 0.12) {
    const prev = this.last.get(param);
    if (prev !== undefined && Math.abs(prev - value) < Math.max(1e-3, Math.abs(value) * 0.004))
      return;
    this.last.set(param, value);
    param.setTargetAtTime(value, this.ctx!.currentTime, tau);
  }
}

function synthStandIn(ctx: AudioContext, id: LayerId) {
  const seconds = 6;
  const brown = id === "cabin" || id === "engine";
  const buffer = loopableNoise(ctx, seconds, brown ? "brown" : "pink");
  const chain = (out: AudioNode): AudioNode => {
    const makeup = ctx.createGain();
    makeup.connect(out);
    const f = ctx.createBiquadFilter();
    f.connect(makeup);
    if (id === "cabin") {
      f.type = "lowpass";
      f.frequency.value = 190;
      f.Q.value = 0.7;
      makeup.gain.value = 1.3;
    } else if (id === "windowAir") {
      f.type = "bandpass";
      f.frequency.value = 1400;
      f.Q.value = 0.5;
      makeup.gain.value = 0.45;
    } else if (id === "wind") {
      f.type = "bandpass";
      f.frequency.value = 420;
      f.Q.value = 0.35;
      makeup.gain.value = 1.0;
      // Slow gusts.
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 0.09;
      depth.gain.value = 160;
      lfo.connect(depth).connect(f.frequency);
      lfo.start();
    } else {
      f.type = "highpass";
      f.frequency.value = 45;
      f.Q.value = 0.5;
      makeup.gain.value = 1.2;
    }
    return f;
  };
  return { buffer, chain };
}

function loopableNoise(ctx: AudioContext, seconds: number, colour: "brown" | "pink") {
  const rate = ctx.sampleRate;
  const len = Math.floor(seconds * rate);
  const fade = Math.floor(0.4 * rate);
  const raw = new Float32Array(len + fade);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0,
    last = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = Math.random() * 2 - 1;
    if (colour === "brown") {
      last = (last + 0.02 * w) / 1.02;
      raw[i] = last * 3.2;
    } else {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
  // Crossfade the tail into the head so the loop point is seamless.
  const buffer = ctx.createBuffer(1, len, rate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) out[i] = raw[i];
  for (let i = 0; i < fade; i++) {
    const a = (i / fade) * (Math.PI / 2);
    out[i] = raw[i] * Math.sin(a) + raw[len + i] * Math.cos(a);
  }
  return buffer;
}

/* Line icons at a light stroke, in the colour of the text. */
function Icon({
  icon: Glyph,
  size = 16,
  className,
}: {
  icon: LucideIcon;
  size?: number;
  className?: string;
}) {
  return (
    <Glyph
      size={size}
      strokeWidth={1.25}
      className={className ? `icon ${className}` : "icon"}
      aria-hidden="true"
      focusable="false"
    />
  );
}

/* One continuous camera move, driven by the scroll.

   inside → through the window → cloud → the aircraft outside → scale.

   The video never plays. The page's scroll position is smoothed (time
   based, so 60 Hz and 120 Hz feel the same), mapped through the timeline
   above, rounded to a real frame of the 24 fps source and only then
   asked of the decoder: once per new frame, never while a seek is still in
   flight, always catching up to the latest position when it lands. The
   film runs on one requestAnimationFrame loop (the engine at the top),
   which reads geometry first and writes styles only when they change. No React state changes while scrolling.

   Type is set like film titles: words come out of focus and draw together,
   small labels track in letter by letter, and every block leaves by going
   soft rather than by moving away. When the film is over, the camera pulls
   back once more: the frame lets go of the screen's edges and becomes a
   picture on the page that follows. */

/* The same film, re-encoded for scrubbing and served from this site: a
   keyframe every 4 frames and no B-frames (as the phone cut), so a seek
   decodes at most 3 frames instead of up to 28. The original
   (${BASE}/film.mp4) has a keyframe only every 29 frames. */
const VIDEO_SRC = "/videos/film.mp4";

const FIRST_STILL = `${BASE}/film-first.webp`;

/* Portrait screens get their own cut: only the band of the frame a phone
   can ever see (x 0.2917–0.8917 of the width, 1152 × 1080), a keyframe
   every 4 frames and no B-frames, so a seek costs at most three decoded
   frames instead of up to 29. Nothing outside that band is ever on screen
   below a 3:5 aspect, whatever the crop's pan. */
const MOBILE = {
  src: `${BASE}/film-phone.mp4`,
  poster: `${BASE}/film-first-phone.webp`,
  x0: 560 / 1920,
  w: 1152 / 1920,
  query: "(max-aspect-ratio: 3/5)",
};

const FINAL_STILL = `${BASE}/film-final.webp`;

/* Short: the page scroll is already eased (Lenis), so this only evens out
   coarse native scroll steps. Longer stacks a second lag on top of Lenis. */
const TAU = 0.03; // s — scroll smoothing time constant

/* The Sound control sits over cloud and bright sky from the window onward;
   white is unreadable there (measured ≤ 2:1), so it turns graphite. */
const BRIGHT_FROM = 5.3;

type Word = { el: HTMLElement; k: number; n: number; char: boolean; t0: number; dur: number };

type Line = { el: HTMLElement; j: number; delay: number; rise: number; words: Word[] };

function CharterFilm() {
  const runRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const grainRef = useRef<HTMLDivElement>(null);
  const cueRef = useRef<HTMLParagraphElement>(null);
  const outroRef = useRef<HTMLDivElement>(null);
  const soundBtnRef = useRef<HTMLButtonElement>(null);
  const soundRef = useRef<AirSound | null>(null);
  const timeRef = useRef(0);
  const [soundOn, setSoundOn] = useState(false);
  const cropped = useMedia(MOBILE.query);
  const geometry = useFilmVars(stageRef, wake);

  useEffect(() => {
    const run = runRef.current;
    const stage = stageRef.current;
    const v = videoRef.current;
    const grain = grainRef.current;
    const cue = cueRef.current;
    const outroEl = outroRef.current;
    const soundBtn = soundBtnRef.current;
    // The crop is only known in the browser; until then nothing is loaded.
    if (cropped === null) return;
    if (!run || !stage || !v || !grain || !cue || !outroEl || !soundBtn) return;

    // Grain, once.
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    grain.style.backgroundImage = `url(${grainTile(128)})`;
    grain.style.backgroundSize = `${128 / dpr}px ${128 / dpr}px`;

    /* React sets `muted` only as a property; iOS also checks the attribute
       before it allows inline playback. */
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.setAttribute("webkit-playsinline", "");

    /* Blocks → lines → words (or letters). The cold open runs on the clock,
       so its words get start times here: letters of the label first, then
       the headline word by word. */
    const beats = [...stage.querySelectorAll<HTMLElement>("[data-beat]")].map((el) => {
      let rise = 0;
      let clock = 200;
      const lines: Line[] = [...el.querySelectorAll<HTMLElement>("[data-l]")].map((line, j) => {
        const spans = [...line.querySelectorAll<HTMLElement>("[data-w]")];
        const words = spans.map((w, k) => {
          const char = w.classList.contains("air-c");
          const word = { el: w, k, n: spans.length, char, t0: clock, dur: char ? 1100 : 1900 };
          clock += char ? 45 : 170;
          return word;
        });
        clock += 260;
        return {
          el: line,
          j,
          delay: line.dataset.delay ? Number(line.dataset.delay) : j,
          rise: line.hasAttribute("data-rise") ? rise++ : -1,
          words,
        };
      });
      return { el, id: el.dataset.beat as BeatId, lines };
    });
    const distance = beats.find((b) => b.id === "distance")!;
    const sil: number[] = [];

    let disposed = false;
    let cur = 0;
    let outro = 0;
    let first = true;
    let requested = -1;
    const introStart = performance.now();
    let rect = run.getBoundingClientRect();
    let outroPx = 1;
    let distBox = { x: 0, y: 0, w: 0 };
    let filmActive = false;

    /* iOS does not load or decode a video nobody has asked to play, so
       it is started muted and stopped straight away. Where even that is
       refused (low power mode) the first touch does it. */
    let woken = false;
    const wakeVideo = () => {
      if (woken) return;
      const attempt = v.play();
      if (!attempt) return;
      /* The film must never run on its own: whatever happens to this
         attempt (resolved, refused, or outlived by a remount), it ends
         paused. */
      attempt
        .then(() => {
          v.pause();
          if (disposed) return;
          woken = true;
          requested = -1; // play may have moved it; seek again
          wake();
        })
        .catch(() => v.pause());
    };
    const onPlaying = () => {
      if (woken) v.pause();
    };

    const read = () => {
      rect = run.getBoundingClientRect();
      outroPx = Math.max(1, outroEl.offsetHeight);
      const d = distance.el;
      distBox = { x: d.offsetLeft, y: d.offsetTop, w: d.offsetWidth };
    };

    const write = (now: number, dt: number) => {
      const g = geometry.current;
      const span = Math.max(1, rect.height - g.h - outroPx);
      const target = clamp(-rect.top / span);
      const outroTarget = clamp((-rect.top - span) / outroPx);
      if (first) {
        cur = target;
        outro = outroTarget;
        first = false;
      }
      cur = follow(cur, target, dt, TAU);
      outro = follow(outro, outroTarget, dt, 0.03);
      const p = cur;
      const t = driveTime(p);
      timeRef.current = t;

      // ——— seek, frame-aware ———
      if (woken && !v.paused) v.pause();
      const idx = Math.min(LAST_FRAME, Math.max(0, Math.floor(t * FPS)));
      if (v.readyState >= 1 && !v.seeking && idx !== requested) {
        v.currentTime = (idx + 0.5) / FPS;
        requested = idx;
      }

      // ——— film transform: crop follows the action on narrow screens,
      //     the held frame keeps easing back by a hair, and in the outro
      //     the picture recedes inside its new frame ———
      const aspect = g.w / Math.max(1, g.h);
      const followCrop = clamp((1.3 - aspect) / 0.45);
      const room = (g.fw - g.w) / 2;
      const pan = followCrop * clamp((0.5 - focusX(t)) * g.fw, -room, room);
      const settle = smooth(clamp((p - SETTLE_RANGE[0]) / (SETTLE_RANGE[1] - SETTLE_RANGE[0])));
      // Triplify: no outro recession; the picture stays edge to edge (below).
      const scale = 1 + SETTLE_SCALE * (1 - settle);
      const shift = cropped ? MOBILE.x0 * g.fw : 0;
      const filmTransform = `translate3d(${(-g.fw / 2 + pan + shift).toFixed(1)}px, ${(-g.fh / 2).toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      put(v, "transform", filmTransform);

      // ——— outro ———
      // Triplify: the frame no longer shrinks into an inset picture on the
      // page. The film stays full bleed to its last frame and the arrival
      // (components/home-arrival.tsx) carries straight on from it.
      put(stage, "clip-path", "none");

      // ——— type ———
      const since = now - introStart;
      let introLeft = false;
      for (const b of beats) {
        const beat = BEATS[b.id];
        let visible = 0;
        let rising = false;
        for (const line of b.lines) {
          if (line.rise >= 0 && beat.rise) {
            /* Rises from behind the fuselage: the line itself only moves;
               the block is clipped along the aircraft's top edge below. */
            const [a, z] = beat.in;
            const u = clamp((p - a - line.rise * RISE.stagger) / (z - a - 2 * RISE.stagger));
            const e = easeOut(u);
            if (e < 1) rising = true;
            visible = Math.max(visible, e);
            put(line.el, "opacity", Math.min(1, e * 7).toFixed(3));
            put(
              line.el,
              "transform",
              `translate3d(0, ${((1 - e) * RISE.depth * g.fh).toFixed(2)}px, 0)`,
            );
            continue;
          }
          for (const w of line.words) {
            let e: number;
            if (b.id === "cold") {
              e = easeOutQuart(clamp((since - w.t0) / w.dur));
              if (e < 1) introLeft = true;
            } else {
              const [a, z] = beat.rise && beat.after ? beat.after : beat.in;
              const lineStart = beat.rise ? 0 : line.delay * STAGGER;
              const step = w.char ? CHAR_STAGGER : WORD_STAGGER;
              e = easeOutQuart(clamp((p - a - lineStart - w.k * step) / (z - a)));
            }
            visible = Math.max(visible, e);
            cine(w, e);
          }
        }
        // Exit: out of focus — fades, softens ≤ 7 px, lifts ≤ 10 px. The
        // final block leaves with the outro.
        const x =
          b.id === "final"
            ? smooth(clamp(outro / 0.42))
            : beat.out
              ? smooth(clamp((p - beat.out[0]) / (beat.out[1] - beat.out[0])))
              : 0;
        const op = 1 - x;
        put(b.el, "opacity", op.toFixed(3));
        put(
          b.el,
          "transform",
          x < 0.001
            ? "none"
            : `translate3d(0, ${(-x * 10).toFixed(2)}px, 0) scale(${(1 + 0.015 * x).toFixed(4)})`,
        );
        put(b.el, "filter", x < 0.02 || op < 0.01 ? "none" : `blur(${(x * 7).toFixed(2)}px)`);
        put(b.el, "visibility", op < 0.003 || visible < 0.003 ? "hidden" : "visible");
        if (beat.rise) {
          put(b.el, "clip-path", rising && visible > 0 ? behindAircraft(t, g, pan, scale) : "none");
        }
      }
      const cueIn = easeOut(clamp((since - 2200) / 1400));
      if (cueIn < 1) introLeft = true;
      const cueOut = smooth(clamp((p - 0.004) / 0.022));
      put(cue, "opacity", (cueIn * (1 - cueOut) * 0.8).toFixed(3));
      put(soundBtn, "color", t >= BRIGHT_FROM ? "var(--air-ink)" : "var(--air-type)");
      const soundAway = smooth(clamp(outro / 0.3));
      put(soundBtn, "opacity", (1 - soundAway).toFixed(3));
      put(soundBtn, "visibility", soundAway > 0.99 ? "hidden" : "visible");

      // ——— sound ———
      soundRef.current?.update(t);
      soundRef.current?.setAudible(filmActive && !document.hidden && outro < 0.5);

      // ——— keep going only while something is still moving ———
      const waitingOnSeek = v.readyState >= 1 && idx !== requested && !v.seeking;
      return cur !== target || outro !== outroTarget || waitingOnSeek || introLeft;
    };

    /* Everything above the aircraft's top edge (in the distance block's own
       coordinates), drawn 2 px high so no letter ever paints onto the
       fuselage. */
    const behindAircraft = (
      t: number,
      g: { w: number; h: number; fw: number; fh: number },
      pan: number,
      scale: number,
    ) => {
      silhouetteAt(t, sil);
      const pts: string[] = [];
      let yFirst = 0;
      let yLast = 0;
      for (let i = SIL_X.length - 1; i >= 0; i--) {
        const x = g.w / 2 + pan + (SIL_X[i] - 0.5) * g.fw * scale - distBox.x;
        const y = g.h / 2 + (sil[i] - 0.5) * g.fh * scale - distBox.y - 2;
        if (i === SIL_X.length - 1) yLast = y;
        if (i === 0) yFirst = y;
        pts.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
      }
      const far = 4000;
      return `polygon(${-far}px ${-far}px, ${distBox.w + far}px ${-far}px, ${distBox.w + far}px ${yLast.toFixed(1)}px, ${pts.join(", ")}, ${-far}px ${yFirst.toFixed(1)}px)`;
    };

    const removeScene = addScene(run, {
      read,
      write,
      onActive: (on) => {
        filmActive = on;
        if (!on) soundRef.current?.setAudible(false);
      },
    });
    const onVisibility = () => {
      if (document.hidden) soundRef.current?.setAudible(false);
      else wake();
    };

    // A finished seek may leave the playhead behind the scroll: catch up.
    const onSeeked = () => wake();
    const onMeta = () => {
      requested = -1;
      wake();
    };
    const onError = () => console.warn(`Could not load ${v.currentSrc || VIDEO_SRC}.`);
    v.addEventListener("seeked", onSeeked);
    v.addEventListener("playing", onPlaying);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("loadeddata", onMeta);
    v.addEventListener("error", onError);
    window.addEventListener("touchend", wakeVideo, { passive: true });
    window.addEventListener("pointerup", wakeVideo, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    wakeVideo();

    return () => {
      disposed = true;
      removeScene();
      v.removeEventListener("seeked", onSeeked);
      v.removeEventListener("playing", onPlaying);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("loadeddata", onMeta);
      v.removeEventListener("error", onError);
      window.removeEventListener("touchend", wakeVideo);
      window.removeEventListener("pointerup", wakeVideo);
      document.removeEventListener("visibilitychange", onVisibility);
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, [geometry, cropped]);

  const toggleSound = () => {
    const s = (soundRef.current ??= new AirSound());
    if (s.enabled) {
      s.disable();
      setSoundOn(false);
    } else {
      void s.enable(timeRef.current);
      setSoundOn(true);
    }
    // The rest of the page may speak too, if sound was asked for here.
    document.documentElement.dataset.sound = s.enabled ? "on" : "off";
  };

  return (
    <section className="air-run" ref={runRef} aria-label="Triplify, flights and hotels">
      <div className="air-outro" ref={outroRef} aria-hidden="true" />
      <div className="air-stage" ref={stageRef}>
        <video
          ref={videoRef}
          className={`air-film${cropped ? " air-film--crop" : ""}`}
          src={cropped === null ? undefined : cropped ? MOBILE.src : VIDEO_SRC}
          poster={cropped === null ? undefined : cropped ? MOBILE.poster : FIRST_STILL}
          muted
          playsInline
          disablePictureInPicture
          disableRemotePlayback
          preload="none"
          tabIndex={-1}
          aria-hidden="true"
        />
        <div className="air-grain" ref={grainRef} aria-hidden="true" />

        <div className="air-copy">
          <div className="air-beat air-cold" data-beat="cold">
            <Label text="Triplify" />
            <h1 className="air-head air-head--cold">
              <span data-l>
                <Split text="A different" />
              </span>
              <span data-l>
                <Split text="point of view." />
              </span>
            </h1>
          </div>

          <div className="air-beat air-inside" data-beat="inside">
            <Label text="Inside" />
          </div>

          <div className="air-beat air-distance" data-beat="distance">
            <Label text="Distance" />
            <h2 className="air-head air-head--big">
              <span data-l data-rise>
                Distance
              </span>
              <span data-l data-rise>
                changes
              </span>
              <span data-l data-rise>
                everything.
              </span>
            </h2>
          </div>

          <div className="air-beat air-final" data-beat="final">
            <Label text="Triplify" />
            <h2 className="air-head air-head--big">
              <span data-l data-delay="1">
                <Split text="The world looks" />
              </span>
              <span data-l data-delay="2">
                <Split text="different" /> <br className="air-mbr" />
                <Split text="from *here.*" />
              </span>
            </h2>
            <p className="air-note" data-l data-delay="5">
              <Split text="Flights and hotels, booked in one place." />
            </p>
          </div>

          <p className="air-cue" ref={cueRef} aria-hidden="true">
            <Icon icon={ArrowDown} size={14} />
            Scroll
          </p>
        </div>

        <button
          ref={soundBtnRef}
          type="button"
          className="air-sound"
          aria-pressed={soundOn}
          onClick={toggleSound}
        >
          <Icon icon={soundOn ? Volume2 : VolumeX} size={18} />
          {soundOn ? "Sound on" : "Sound"}
        </button>
      </div>
    </section>
  );
}

/* A word comes out of focus: from soft, faint and a little apart to sharp
   and set. Letters of a label track in from wide spacing. */
function cine(w: Word, e: number) {
  const inv = 1 - e;
  const mid = (w.n - 1) / 2;
  const dx = (w.k - mid) * (w.char ? 0.14 : 0.18) * inv;
  const dy = w.char ? 0 : 0.28 * inv;
  put(w.el, "opacity", Math.pow(e, 1.25).toFixed(3));
  put(
    w.el,
    "transform",
    inv < 0.001 ? "none" : `translate3d(${dx.toFixed(3)}em, ${dy.toFixed(3)}em, 0)`,
  );
  const blur = inv * (w.char ? 4 : 11);
  put(w.el, "filter", blur < 0.05 ? "none" : `blur(${blur.toFixed(2)}px)`);
}

const easeOutQuart = (u: number) => 1 - Math.pow(1 - u, 4);

/* Words as separate spans (spaces stay real text between them). A word in
 *asterisks* is set as the serif accent. */
function Split({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => {
        const accent = w.length > 2 && w.startsWith("*") && w.endsWith("*");
        return (
          <Fragment key={i}>
            <span className={`air-w${accent ? " accent" : ""}`} data-w>
              {accent ? w.slice(1, -1) : w}
            </span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        );
      })}
    </>
  );
}

/* A label whose letters track in; screen readers get the plain text. */
function Label({ text }: { text: string }) {
  return (
    <p className="air-label" data-l>
      <span className="air-sr">{text}</span>
      <span aria-hidden="true">
        {[...text].map((c, i) => (
          <span key={i} className="air-c" data-w>
            {c === " " ? "\u00a0" : c}
          </span>
        ))}
      </span>
    </p>
  );
}

function CharterStill() {
  const openRef = useRef<HTMLElement>(null);
  const endRef = useRef<HTMLElement>(null);
  useFilmVars(openRef);
  useFilmVars(endRef);
  return (
    <>
      <section className="air-still" ref={openRef}>
        <Image
          className="air-still-img air-still-img--cabin"
          src={FIRST_STILL}
          alt="An aircraft cabin in evening light, a round window full of cloud."
          fill
          sizes="100vw"
        />
        <div className="air-copy">
          <div className="air-beat air-cold">
            <p className="air-label">Triplify</p>
            <h1 className="air-head air-head--cold">
              <span>A different</span>
              <span>point of view.</span>
            </h1>
          </div>
        </div>
      </section>
      <section className="air-still" ref={endRef}>
        <Image
          className="air-still-img air-still-img--wide"
          src={FINAL_STILL}
          alt="A small private jet above the clouds, under a wide sky."
          fill
          sizes="100vw"
        />
        <div className="air-copy">
          <div className="air-beat air-final">
            <p className="air-label">Triplify</p>
            <h2 className="air-head air-head--big">
              <span>The world looks</span>
              <span>
                different <br className="air-mbr" />
                from here.
              </span>
            </h2>
            <p className="air-note">Flights and hotels, booked in one place.</p>
          </div>
        </div>
      </section>
    </>
  );
}

type Geometry = { w: number; h: number; fw: number; fh: number };

/* The film's own box (16:9, covering the element), published as CSS
   variables so type can be placed in the picture's coordinates: a line set
   on the cabin wall stays on the wall when a 16:10 screen crops the sides. */
function useFilmVars(ref: RefObject<HTMLElement | null>, onChange?: () => void) {
  const geometry = useRef<Geometry>({ w: 1, h: 1, fw: 1, fh: 1 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const write = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const fw = Math.max(w, (h * 16) / 9);
      const fh = Math.max(h, (w * 9) / 16);
      geometry.current = { w, h, fw, fh };
      el.style.setProperty("--fw", `${fw}px`);
      el.style.setProperty("--fh", `${fh}px`);
      el.style.setProperty("--fl", `${(w - fw) / 2}px`);
      el.style.setProperty("--ft", `${(h - fh) / 2}px`);
      onChange?.();
    };
    write();
    const ro = new ResizeObserver(write);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, onChange]);
  return geometry;
}

/* null until the page runs in a browser. */
function useMedia(query: string) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const change = () => setOn(mq.matches);
    change();
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, [query]);
  return on;
}

/* prefers-reduced-motion. The server renders the moving version; the
   still one takes over on the first pass in the browser. */
function useStill() {
  const [still, setStill] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setStill(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return still;
}

export function CabinToSkyFilmHero() {
  const still = useStill();
  return (
    <div className="ctsf">
      <style>{CSS}</style>
      {still ? <CharterStill /> : <CharterFilm />}
    </div>
  );
}

const CSS = `
.ctsf {
  --air-paper: #eef0f2; /*  cool off-white */
  --air-pearl: #f5f6f5; /*  pearl white */
  --air-cloud: #dde1e4; /*  cloud grey */
  --air-silver: #a8afb5; /* brushed silver */
  --air-sky: #c9d6e1; /*    pale blue */
  --air-ink: #1c2228; /*    graphite — only where white cannot be read */
  --air-ink-soft: rgb(28 34 40 / 0.7);
  --air-type: #ffffff; /*   type over the film */
  --air-type-soft: rgb(255 255 255 / 0.84);
  /* White over pale sky measures ~2:1; a wide, faint, cool shadow gives the
     letters an edge without reading as a glow. */
  --air-lift: 0 0 1px rgb(16 24 34 / 0.12), 0 1px 3px rgb(16 24 34 / 0.1),
    0 6px 34px rgb(16 24 34 / 0.2);

  --g: clamp(24px, 3.3vw, 56px);
  --top: clamp(20px, 3.2svh, 34px);
  --toolbar: calc(100lvh - 100svh); /* iOS: part of the stage under the toolbar */

  font-family: "Hanken Grotesk", system-ui, sans-serif;
  /* Spacing is set against the browser default, not a reset's 1.5. */
  line-height: normal;
  color: var(--air-ink);
  background: var(--air-paper);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
}

/* Many projects reset media to fit their box (max-width: 100%, display:
   block). Some pictures here are deliberately wider than their box, so they
   keep the browser's own defaults. */
.ctsf :where(img, video, svg) {
  display: inline;
  max-width: none;
  vertical-align: baseline;
}

/* ——— run & stage ——— */

.ctsf .air-run {
  --outro: 80svh; /* after the held frame: the film becomes a picture */
  position: relative;
  height: calc(650svh + var(--outro));
}

.ctsf .air-outro {
  position: absolute;
  left: 0;
  top: 0;
  width: 1px;
  height: var(--outro);
  visibility: hidden;
  pointer-events: none;
}

.ctsf .air-stage {
  position: sticky;
  top: 0;
  height: 100vh;
  height: 100lvh;
  overflow: hidden;
  background: var(--air-cloud);
  contain: layout paint;
  isolation: isolate;
}

.ctsf .air-film {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--fw, 100%);
  height: var(--fh, 100%);
  object-fit: cover;
  transform: translate(-50%, -50%);
  transform-origin: 50% 50%;
  will-change: transform;
  pointer-events: none;
  background: transparent;
}

/* The mobile cut: a band of the frame, laid where it sits in the whole
   picture (see MOBILE above). It still scales about the centre of
   the whole frame. */
.ctsf .air-film--crop {
  width: calc(var(--fw, 100%) * 0.6);
  transform-origin: calc((0.5 - 560 / 1920) / 0.6 * 100%) 50%;
}

.ctsf .air-grain {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-repeat: repeat;
  image-rendering: pixelated;
  transform: translateZ(0);
}

/* ——— type ——— */

.ctsf .air-copy {
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: var(--air-type);
}

.ctsf .air-beat {
  position: absolute;
  margin: 0;
  opacity: 0;
  visibility: hidden;
}

.ctsf .air-beat [data-l] {
  display: block;
}

.ctsf .air-beat [data-w] {
  display: inline-block;
  opacity: 0;
}

.ctsf .air-beat [data-rise] {
  opacity: 0;
  will-change: transform;
}

.ctsf .air-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.ctsf .air-label {
  margin: 0 0 clamp(14px, 1.7svh, 22px);
  font-size: 11px;
  font-weight: 520;
  line-height: 1;
  letter-spacing: 0.17em;
  text-transform: uppercase;
  color: var(--air-type-soft);
  text-shadow: var(--air-lift);
}

.ctsf .air-head {
  margin: 0;
  font-weight: 450;
  line-height: 1.02;
  letter-spacing: -0.045em;
  white-space: nowrap;
  text-shadow: var(--air-lift);
}

.ctsf .air-head > span {
  display: block;
}

.ctsf .air-head--cold {
  font-size: min(calc(var(--fw) * 0.03), 5.8svh);
}

.ctsf .air-head--big {
  font-size: min(calc(var(--fw) * 0.042), 7.4svh);
}

.ctsf .air-note {
  margin: clamp(18px, 2.4svh, 28px) 0 0;
  font-size: 13px;
  font-weight: 420;
  line-height: 1.45;
  letter-spacing: 0.005em;
  color: var(--air-type-soft);
  text-shadow: var(--air-lift);
}

.ctsf .air-mbr {
  display: none;
}

/* Cabin: the plain wall above the seat, left of the small window. By the
   time INSIDE appears the camera has moved in and the overhead bin's shadow
   has come down, so it sits lower, on the lit part of the wall. */
.ctsf .air-cold,
.ctsf .air-inside {
  left: max(var(--g), calc(var(--fl) + var(--fw) * 0.105));
  top: max(calc(var(--top) + 48px), calc(var(--ft) + var(--fh) * 0.17));
}

.ctsf .air-inside {
  top: max(calc(var(--top) + 48px), calc(var(--ft) + var(--fh) * 0.25));
}

/* Pull-back: open sky above and ahead of the aircraft. */
.ctsf .air-distance {
  left: calc(var(--fl) + var(--fw) * 0.565);
  top: max(calc(var(--top) + 48px), calc(var(--ft) + var(--fh) * 0.085));
}

/* Wide frame: the band of sky over the small aircraft. */
.ctsf .air-final {
  left: max(var(--g), calc(var(--fl) + var(--fw) * 0.06));
  top: max(calc(var(--top) + 48px), calc(var(--ft) + var(--fh) * 0.085));
}

.ctsf .air-cue {
  position: absolute;
  left: var(--g);
  bottom: calc(var(--toolbar) + var(--top));
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 10px;
  font-weight: 560;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  opacity: 0;
}

/* ——— sound ——— */

.ctsf .air-sound {
  position: absolute;
  top: calc(var(--top) - 10px);
  right: calc(var(--g) - 10px);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  border: 0;
  background: none;
  color: var(--air-type);
  font: inherit;
  font-size: 11px;
  font-weight: 520;
  line-height: 1;
  letter-spacing: 0.17em;
  text-transform: uppercase;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color 700ms ease;
}

.ctsf .air-sound .icon {
  flex: none;
}

.ctsf .air-sound:focus-visible {
  outline: 1px solid currentColor;
  outline-offset: 2px;
}

/* ——— narrow / portrait ——— */

@media (max-width: 640px), (max-aspect-ratio: 4/5) {
  .ctsf {
    --g: 22px;
  }

  .ctsf .air-run {
    --outro: 60svh;
    height: calc(460svh + var(--outro));
  }

  .ctsf .air-head--cold {
    font-size: clamp(28px, 8.6vw, 42px);
  }

  .ctsf .air-head--big {
    font-size: clamp(30px, 9.4vw, 46px);
  }

  .ctsf .air-label {
    font-size: 10px;
  }

  /* Portrait crop of the cabin: the window fills the middle and its bezel
     comes almost to the top, but under the console the side panel is dark
     and even (measured luma ~80). The cabin copy sits there, in pearl. */
  .ctsf .air-cold,
  .ctsf .air-inside {
    left: var(--g);
    top: auto;
    bottom: calc(var(--toolbar) + env(safe-area-inset-bottom, 0px) + 9svh);
  }

  /* Exterior copy sits high, in the sky above the aircraft. */
  .ctsf .air-distance,
  .ctsf .air-final {
    left: var(--g);
    top: calc(env(safe-area-inset-top, 0px) + 10svh);
  }

  .ctsf .air-beat .air-note {
    display: none;
  }

  .ctsf .air-mbr {
    display: inline;
  }

  /* The bottom of the portrait cabin crop is the dark side panel. */
  .ctsf .air-cue {
    bottom: calc(var(--toolbar) + env(safe-area-inset-bottom, 0px) + 4.5svh);
  }

  .ctsf .air-sound {
    top: calc(env(safe-area-inset-top, 0px) + 8px);
  }
}

/* ——— reduced motion: two held frames, no scrubbing ——— */

.ctsf .air-still {
  position: relative;
  height: 100svh;
  min-height: 540px;
  overflow: hidden;
  background: var(--air-cloud);
}

.ctsf .air-still-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ctsf .air-still .air-beat,
.ctsf .air-still .air-beat > *,
.ctsf .air-still .air-head > span {
  opacity: 1;
  visibility: visible;
}

@media (max-width: 640px), (max-aspect-ratio: 4/5) {
  .ctsf .air-still-img--cabin {
    object-position: 77% 50%;
  }
  .ctsf .air-still-img--wide {
    object-position: 48% 50%;
  }
}

/* One accent word per headline: Instrument Serif italic. */
.ctsf .accent {
  font-family: "Instrument Serif", Georgia, serif;
  font-style: italic;
  font-weight: 400;
  font-size: 1.1em;
  line-height: 0.9;
  letter-spacing: -0.01em;
}
`;

export default CabinToSkyFilmHero;
