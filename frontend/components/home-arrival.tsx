"use client";

import { useLenis } from "lenis/react";
import { useEffect, useRef, type ReactNode } from "react";

/*
 * The arrival: the cabin-to-sky film continues into a descent to the coast.
 *
 * The film ends, full bleed, with the aircraft in a wide sky. This section
 * is pulled up over the film's last screen (see .arrival in globals.css).
 * At the moment the film's frame settles, an identical frame — the film's
 * own final still, placed and scaled exactly like the video — takes over
 * without a visible cut. The picture stays edge to edge throughout.
 *
 * Then, driven by the scroll:
 *   1  descent    the camera banks and drops into the cloud bank
 *   2  cloud      cloud layers rush up past the camera, the frame whites
 *                 out (the film's own language from the cabin window)
 *   3  break      the cloud parts from the centre with a warm burst of
 *                 light; an aerial of a coast at sunset comes through in the
 *                 film's dusk grade and warms into its own colours
 *   4  arrival    the camera levels out over the coast and the hero
 *                 copy rises into place, line by line
 * An altitude title in the film's label style counts the descent down from
 * 38,000 ft to sea level.
 *
 * Under reduced motion it is a plain, static island hero (the video's
 * poster frame; the video never starts).
 */

/* The film's final frame, the same asset the film component uses. */
const FINAL_STILL =
  "https://systra.tools/templates/private-charter/film-final.webp";

/* The film's settled scale at its last frame (it no longer recedes). */
const FILM_END_SCALE = 1;

/* On narrow screens the film's crop follows the nose: focus 0.53 of the
   frame's width at its final frame. */
const FILM_END_FOCUS = 0.53;

const CRUISE_FT = 38000;
/* A slow drone drift over a misty headland at sunset (Pexels video 8379207,
   Pexels licence). Mirrored, so the dark headland sits behind the headline
   and the sun on the right; graded in the file to match the dusk palette
   (saturation 0.8, brightness 0.85, contrast 1.05), so the browser does no
   filtering per frame; encoded forward then reversed so it loops without a
   cut. 1600 px, 25 fps, no audio, 5.6 MB. */
const ISLAND_VIDEO = "/videos/sunset.mp4";
const ISLAND_POSTER = "/images/sunset-poster.jpg";

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (u: number) => u * u * (3 - 2 * u);
const range = (p: number, a: number, b: number) => smooth(clamp((p - a) / (b - a)));
/** 0 → 1 → 0 over [a, b] → [c, d]. */
const bell = (p: number, a: number, b: number, c: number, d: number) =>
  range(p, a, b) * (1 - range(p, c, d));

/* Style writes only when the value changes. */
/* Soft billows in the film's dusk palette (pearl, ivory, peach): only light
   values, so nothing dark smears across the frame as it passes. Painted once
   into a small canvas that the compositor stretches: moving it then costs
   nothing, where a full-size gradient layer would be re-rasterised. */
const BILLOWS: [x: number, y: number, rx: number, ry: number, rgb: string, a: number][] = [
  [0.18, 0.58, 0.3, 0.42, "255,214,150", 0.95],
  [0.46, 0.46, 0.34, 0.48, "255,190,120", 0.92],
  [0.74, 0.6, 0.28, 0.4, "255,222,165", 0.95],
  [0.6, 0.78, 0.4, 0.34, "247,160,112", 0.88],
  [0.3, 0.82, 0.36, 0.3, "240,138,118", 0.82],
];
function paintCloud(canvas: HTMLCanvasElement) {
  const w = 280;
  const h = 160;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  for (const [x, y, rx, ry, rgb, a] of BILLOWS) {
    ctx.save();
    ctx.translate(x * w, y * h);
    ctx.scale(rx * w, ry * h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.7, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  /* Feather all four edges to nothing, so the layer never shows where it
     ends (it would, as a hard line, against the coloured glow). */
  ctx.globalCompositeOperation = "destination-in";
  for (const [x1, y1] of [[0, h], [w, 0]] as const) {
    const g = ctx.createLinearGradient(0, 0, x1, y1);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.18, "rgba(0,0,0,1)");
    g.addColorStop(0.82, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = "source-over";
}

const written = new WeakMap<HTMLElement, Record<string, string>>();
function put(el: HTMLElement, prop: string, value: string) {
  let c = written.get(el);
  if (!c) written.set(el, (c = {}));
  if (c[prop] === value) return;
  c[prop] = value;
  el.style.setProperty(prop, value);
}

/* The header's gradient along the arrival (0..1): the cabin's warm taupe,
   warm cloud, the sunset coast below, then the dusk of the page below the hero. Dark enough
   throughout for its white type. */
const HEADER_KEYS: [number, string, string][] = [
  [0, "#241c18", "#5e4a3e"], // espresso to taupe, the cabin's warm leather
  [0.4, "#4a2414", "#9a4a22"],
  [0.62, "#2e1c12", "#6e4424"], // the coast at sunset
  [0.85, "#24170f", "#4e3420"],
  [1, "#1a1410", "#2a1c14"], // the dusk background below the hero
];
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function headerColours(q: number): [string, string] {
  let i = 0;
  while (i < HEADER_KEYS.length - 2 && q > HEADER_KEYS[i + 1][0]) i++;
  const [qa, a1, b1] = HEADER_KEYS[i];
  const [qb, a2, b2] = HEADER_KEYS[i + 1];
  const u = smooth(clamp((q - qa) / Math.max(0.0001, qb - qa)));
  const mix = (x: string, y: string) => {
    const [r1, g1, bl1] = hex(x);
    const [r2, g2, bl2] = hex(y);
    return `rgb(${Math.round(r1 + (r2 - r1) * u)} ${Math.round(g1 + (g2 - g1) * u)} ${Math.round(bl1 + (bl2 - bl1) * u)})`;
  };
  return [mix(a1, a2), mix(b1, b2)];
}

export function HomeArrival({ children }: { children: ReactNode }) {
  const runRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLImageElement>(null);
  const planeBlurRef = useRef<HTMLCanvasElement>(null);
  const duskRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const cloudARef = useRef<HTMLCanvasElement>(null);
  const cloudBRef = useRef<HTMLCanvasElement>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const lakeRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLParagraphElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);

  /* Lenis drives the page scroll. The scene is drawn from inside its scroll
     callback, in the same animation frame in which Lenis moves the page, so
     the sticky stage and everything animated on it move together. Waiting
     for the native scroll event instead draws a frame or two late, which
     reads as judder however fast each frame is. */
  const lenis = useLenis();

  useEffect(() => {
    const run = runRef.current;
    const stage = stageRef.current;
    const frameEl = frameRef.current;
    const plane = planeRef.current;
    const cloudA = cloudARef.current;
    const cloudB = cloudBRef.current;
    const wash = washRef.current;
    const lake = lakeRef.current;
    const hud = hudRef.current;
    const copy = copyRef.current;
    const planeBlur = planeBlurRef.current;
    const dusk = duskRef.current;
    const base = baseRef.current;
    if (
      !run || !stage || !frameEl || !plane || !planeBlur || !cloudA || !cloudB ||
      !wash || !lake || !dusk || !base || !hud || !copy
    )
      return;
    /* The site header on the home page: sticky, out of the way while the
       film plays, back when the film ends, its gradient following the
       scene (dusk sky → warm cloud → ocean → the site's charcoal). */
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>(".site-header");
    root.dataset.hero = "top";
    const headerAt = (state: "top" | "hidden" | "shown", q: number) => {
      if (root.dataset.hero !== state) root.dataset.hero = state;
      if (!header) return;
      const [a, b] = headerColours(q);
      put(header, "--hdr-a", a);
      put(header, "--hdr-b", b);
    };
    const clearHeader = () => {
      delete root.dataset.hero;
      header?.style.removeProperty("--hdr-a");
      header?.style.removeProperty("--hdr-b");
      if (header) written.delete(header);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Still a sticky header, at rest in the site's own colour.
      headerAt("shown", 1);
      return clearHeader;
    }

    const hudLabel = hud.querySelector<HTMLElement>("[data-hud-label]")!;
    const hudValue = hud.querySelector<HTMLElement>("[data-hud-value]")!;
    const lines = [...copy.querySelectorAll<HTMLElement>(".hero-copy > *")];
    const caption = copy.querySelector<HTMLElement>(".photo-caption");
    /* The soft-focus twin of the still is painted once into a small canvas
       (blurred and brightened there) and then only moved and faded. A CSS
       filter on a layer that moves would be re-run on every frame. Drawn
       small and stretched, it is soft even where canvas filters are missing. */
    const still = document.createElement("img");
    still.decoding = "async";
    still.onload = () => {
      const w = 320;
      const h = Math.round((w * still.naturalHeight) / Math.max(1, still.naturalWidth));
      planeBlur.width = w;
      planeBlur.height = h;
      const ctx = planeBlur.getContext("2d");
      if (!ctx) return;
      const filters = typeof (ctx as { filter?: string }).filter === "string";
      if (filters) ctx.filter = "blur(2px) brightness(1.32)";
      ctx.drawImage(still, 0, 0, w, h);
      if (!filters) {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = "rgb(255 255 255 / 0.22)";
        ctx.fillRect(0, 0, w, h);
      }
    };
    still.src = FINAL_STILL;
    /* The island video: fetched once the descent begins, and only playing
       while it can be seen (the cloud has broken and the stage is on
       screen), so it never competes with the descent for the decoder. */
    const islandVideo = lake.querySelector("video");
    // React sets `muted` only as a property; iOS also checks the attribute.
    islandVideo?.setAttribute("muted", "");
    let islandPlaying = false;
    const playIsland = (on: boolean) => {
      if (!islandVideo || on === islandPlaying) return;
      islandPlaying = on;
      if (on) islandVideo.play()?.catch(() => (islandPlaying = false));
      else islandVideo.pause();
    };
    paintCloud(cloudA);
    paintCloud(cloudB);

    /* The film's video scale as it is on screen right now (written by the
       film's own loop): it may still be easing to rest when this takes over. */
    const filmVideo = document.querySelector<HTMLElement>(".ctsf .air-film");
    const liveScale = () => {
      const s = filmVideo?.style.transform.match(/scale\(([\d.]+)\)/);
      return s ? Number(s[1]) : FILM_END_SCALE;
    };

    /* Heavy layers (photographs, pre-blurred twins, large gradients) are
       only live around their own moment. A little before a layer is needed
       it is switched on at 0.3 % (invisible, but rasterised, so the browser
       prepares it during a quiet stretch rather than mid-reveal); once its
       part is over it is switched off entirely, so only a few layers are
       ever composited at once. */
    let p = 0;
    /* Nothing on the stage may show before it takes over from the film: a
       child's own `visibility: visible` would override the hidden stage. */
    let shown = false;
    const layer = (el: HTMLElement, v: number, from: number, to: number) => {
      const live = shown && (v > 0.001 || (p >= from && p <= to));
      put(el, "visibility", live ? "visible" : "hidden");
      put(el, "opacity", (live ? Math.max(0.003, v) : 0).toFixed(3));
    };

    let raf = 0;
    const frame = () => {
      raf = 0;
      const rect = run.getBoundingClientRect();
      const w = window.innerWidth;
      const h = stage.clientHeight || window.innerHeight;
      p = clamp(-rect.top / Math.max(1, rect.height - h));

      /* This section starts over the film's last screen. Until it reaches
         the top it must not cover the film; from then on the film below is
         showing the very same settled frame, so the take-over is invisible. */
      shown = rect.top <= 0.5;
      put(stage, "visibility", shown ? "visible" : "hidden");
      const onScreen = rect.top <= 0.5 && rect.bottom > 0;
      if (islandVideo && p > 0.04 && islandVideo.preload !== "auto") islandVideo.preload = "auto";
      playIsland(onScreen && p > 0.44);
      // Header: at the very top as usual; hidden over the film; back as
      // soon as the film has ended and this section has taken over.
      headerAt(
        rect.top <= 0.5 ? "shown" : window.scrollY < 8 ? "top" : "hidden",
        rect.bottom < h ? 1 : p,
      );
      if (rect.top > h || rect.bottom < 0) return;

      /* The film may still be easing to rest when this section takes
         over on a quick scroll: follow its live scale until it settles. */
      const film = { scale: liveScale() };
      if (rect.top <= 0.5 && p < 0.6 && Math.abs(film.scale - FILM_END_SCALE) > 0.0002) wake();

      /* ——— 1 · descent: bank and drop into the cloud bank ———
         The still sits exactly where the film left its video: a 16:9 box
         covering the stage, crop following the nose on narrow screens. */
      const fw = Math.max(w, (h * 16) / 9);
      const fh = Math.max(h, (w * 9) / 16);
      const followCrop = clamp((1.3 - w / Math.max(1, h)) / 0.45);
      const room = (fw - w) / 2;
      const pan = followCrop * clamp((0.5 - FILM_END_FOCUS) * fw, -room, room);
      const dip = range(p, 0.03, 0.5);
      const bank = -2.2 * bell(p, 0.03, 0.3, 0.32, 0.55);
      /* Only transform and opacity change per frame (compositor work, no
         repaint): the soft focus is a pre-blurred twin cross-fading in, not
         an animated blur. */
      const planeTransform = `translate3d(${(-fw / 2 + pan).toFixed(1)}px, ${(-fh / 2 - 0.24 * fh * dip).toFixed(1)}px, 0) rotate(${bank.toFixed(3)}deg) scale(${(film.scale * (1 + 1.25 * dip)).toFixed(4)})`;
      const planeSoft = range(p, 0.16, 0.44);
      const planeGone = range(p, 0.5, 0.56);
      for (const img of [plane, planeBlur]) {
        put(img, "width", `${fw}px`);
        put(img, "height", `${fh}px`);
        put(img, "transform", planeTransform);
      }
      layer(plane, (1 - planeSoft) * (1 - planeGone), -1, 0.5);
      layer(planeBlur, planeSoft * (1 - planeGone), 0.08, 0.56);

      /* ——— 2 · cloud: layers rush up past the camera ——— */
      const rushA = clamp((p - 0.16) / 0.4);
      const rushB = clamp((p - 0.22) / 0.44);
      put(cloudA, "transform", `translate3d(0, ${((0.9 - 2.1 * rushA) * h).toFixed(1)}px, 0) scale(1.6)`);
      put(cloudB, "transform", `translate3d(0, ${((1.1 - 2.6 * rushB) * h).toFixed(1)}px, 0) scale(-2.3, 2.3)`);
      layer(cloudA, bell(p, 0.16, 0.28, 0.48, 0.58), 0.1, 0.58);
      layer(cloudB, 0.85 * bell(p, 0.22, 0.34, 0.56, 0.68), 0.14, 0.68);

      // Deep in the cloud: everything goes to soft white.
      layer(wash, bell(p, 0.3, 0.44, 0.5, 0.56), 0.24, 0.56);

      /* ——— 3 · below the cloud base: the island comes up from beneath ———
         The cloud base is one tall layer, solid at the top and feathered at
         its lower edge. It slides up and off the screen, so the island
         shows first at the bottom of the frame, as it does when an aircraft
         drops out of the cloud. Meanwhile the camera levels out: the island
         eases from a slight zoom to rest, and the dusk tint lifts off it. */
      layer(lake, range(p, 0.44, 0.48), 0.04, 2);
      const exit = range(p, 0.5, 0.74);
      put(base, "transform", `translate3d(0, ${(-1.45 * exit * h).toFixed(1)}px, 0)`);
      layer(base, range(p, 0.42, 0.47) * (1 - range(p, 0.7, 0.76)), 0.34, 0.76);
      const land = 1 - Math.pow(1 - clamp((p - 0.46) / 0.48), 3); // eases out
      put(lake, "transform", `translate3d(0, ${((1 - land) * 0.05 * h).toFixed(1)}px, 0) scale(${(1.22 - 0.22 * land).toFixed(4)})`);
      layer(dusk, 0.8 * (1 - range(p, 0.56, 0.84)), 0.04, 0.84);

      /* ——— altitude title, in the film's label style ——— */
      const descent = range(p, 0.06, 0.88);
      const feet = Math.round((CRUISE_FT * (1 - descent)) / 50) * 50;
      const label = p > 0.8 ? "Coastal arrival" : "Descending";
      const value = feet <= 0 ? "Sea level" : `${feet.toLocaleString("en-US")} ft`;
      if (hudLabel.textContent !== label) hudLabel.textContent = label;
      if (hudValue.textContent !== value) hudValue.textContent = value;
      put(hud, "opacity", bell(p, 0.04, 0.12, 0.86, 0.95).toFixed(3));
      // Graphite over bright cloud (white measures too low there), like the
      // film's Sound control; white again once the island shows through.
      put(hud, "color", p > 0.28 && p < 0.56 ? "#1c2228" : "#ffffff");

      /* ——— 4 · arrival: the copy rises into place, line by line ———
         Transform and opacity only, and the transform is never dropped, so
         the text is rasterised once and then only moved. */
      lines.forEach((line, i) => {
        const e = range(p, 0.74 + i * 0.035, 0.86 + i * 0.035);
        put(line, "opacity", e.toFixed(3));
        put(line, "transform", `translate3d(0, ${((1 - e) * 22).toFixed(1)}px, 0)`);
      });
      if (caption) put(caption, "opacity", range(p, 0.86, 0.96).toFixed(3));
      put(copy, "visibility", p < 0.72 ? "hidden" : "visible");
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const now = () => {
      cancelAnimationFrame(raf);
      frame();
    };
    frame();
    /* With Lenis: draw synchronously on its scroll. Without it (reduced
       motion is handled above; this is a fallback): the native event. */
    const offLenis = lenis?.on("scroll", now);
    if (!lenis) window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake);
    return () => {
      cancelAnimationFrame(raf);
      clearHeader();
      offLenis?.();
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
    };
  }, [lenis]);

  return (
    <section className="arrival" ref={runRef} aria-labelledby="hero-title">
      <div className="arrival-stage" ref={stageRef}>
        <div className="arrival-frame" ref={frameRef}>
          {/* eslint-disable-next-line @next/next/no-img-element -- remote film still, sized by hand to match the video */}
          <img
            ref={planeRef}
            className="arrival-plane"
            src={FINAL_STILL}
            alt=""
            aria-hidden="true"
            decoding="async"
          />
          <canvas
            ref={planeBlurRef}
            className="arrival-plane arrival-plane--soft"
            aria-hidden="true"
          />
          <canvas className="arrival-cloud" ref={cloudARef} aria-hidden="true" />
          <div className="arrival-wash" ref={washRef} aria-hidden="true" />
          <div className="arrival-lake" ref={lakeRef}>
            <video
              className="hero-photo arrival-video"
              src={ISLAND_VIDEO}
              poster={ISLAND_POSTER}
              muted
              loop
              playsInline
              preload="metadata"
              aria-hidden="true"
            />
            {/* The warm grade: tint, vignette and a fade into the page. */}
            <div className="arrival-grade-tint" aria-hidden="true" />
            <div className="arrival-grade-vignette" aria-hidden="true" />
            <div className="arrival-grade-fade" aria-hidden="true" />
            <div className="hero-shade" />
            <div className="arrival-dusk" ref={duskRef} aria-hidden="true" />
          </div>
          <div className="arrival-base" ref={baseRef} aria-hidden="true" />
          <canvas
            className="arrival-cloud arrival-cloud--near"
            ref={cloudBRef}
            aria-hidden="true"
          />
          <p className="arrival-hud" ref={hudRef} aria-hidden="true">
            <span data-hud-label>Descending</span>
            <span className="arrival-hud-rule" />
            <span data-hud-value>38,000 ft</span>
          </p>
          <div className="arrival-copy" ref={copyRef}>
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
