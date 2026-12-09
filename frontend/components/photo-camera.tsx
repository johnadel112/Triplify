"use client";

import { useEffect } from "react";

/*
 * The photographs below the hero, filmed rather than printed.
 *
 * Each photo is treated as a live camera shot:
 *   handheld   it never quite holds still: a slow, slight drift, roll and
 *              breathing, different for every photo (sums of slow sines)
 *   look       with a mouse, the destination card under the pointer tilts
 *              in 3D towards it and the picture inside pans the other way,
 *              as if the operator turned to look; the full-bleed photo
 *              looks around more gently, following the pointer anywhere
 *   dolly      as the page scrolls, the picture travels a little slower
 *              than its frame (depth), and the full-bleed shot pushes in
 *
 * Every motion is a transform on an element of its own (the card, the
 * image inside it), eased towards its target each frame: compositor work,
 * no repaint. The photos are scaled up a little so their edges never show.
 * The loop runs only while a photo is on screen, and not at all under
 * reduced motion.
 */

const CARDS = ".home-dusk .destination-image";
const STAGES = ".home-dusk .dusk-break";
const EASE = 0.1; // per 60 Hz frame

type Shot = {
  frame: HTMLElement; // what tilts (cards) or holds the picture (stage)
  img: HTMLElement;
  stage: boolean;
  seed: number;
  visible: boolean;
  // eased look (-1..1) and tilt
  lx: number;
  ly: number;
};

const clamp = (v: number, lo = -1, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

export function PhotoCamera() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    const shots: Shot[] = [];
    const add = (frame: HTMLElement, stage: boolean) => {
      const img = (stage ? frame.querySelector(".dusk-break-media img") : frame.querySelector("img")) as HTMLElement | null;
      if (!img) return;
      frame.dataset.camera = stage ? "stage" : "card";
      shots.push({ frame, img, stage, seed: shots.length * 1.7 + 0.4, visible: false, lx: 0, ly: 0 });
    };
    document.querySelectorAll<HTMLElement>(CARDS).forEach((el) => add(el, false));
    document.querySelectorAll<HTMLElement>(STAGES).forEach((el) => add(el, true));
    if (!shots.length) return;

    let px = -1e4; // pointer, viewport coordinates
    let py = -1e4;
    let pointerIn = false;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      px = e.clientX;
      py = e.clientY;
      pointerIn = true;
      wake();
    };
    const onLeave = () => {
      pointerIn = false;
    };

    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      const k = 1 - Math.pow(1 - EASE, dt * 60);
      const t = now / 1000;
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      let any = false;

      // Read every rectangle first, then write: one layout per frame.
      const rects = shots.map((s) => (s.visible ? s.frame.getBoundingClientRect() : null));
      shots.forEach((s, i) => {
        const r = rects[i];
        if (!r) return;
        any = true;

        // Where the camera wants to look (-1..1 on each axis).
        let wx = 0;
        let wy = 0;
        if (finePointer && pointerIn) {
          if (s.stage) {
            wx = clamp((px / vw) * 2 - 1);
            wy = clamp((py / vh) * 2 - 1);
          } else if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
            wx = clamp(((px - r.left) / r.width) * 2 - 1);
            wy = clamp(((py - r.top) / r.height) * 2 - 1);
          }
        }
        s.lx += (wx - s.lx) * k;
        s.ly += (wy - s.ly) * k;

        // Handheld: slow, slightly irregular drift, roll and breathing.
        const a = s.seed;
        const hx = Math.sin(t * 0.37 + a) * 0.45 + Math.sin(t * 0.83 + a * 2.1) * 0.2; // %
        const hy = Math.sin(t * 0.29 + a * 1.3) * 0.4 + Math.sin(t * 0.71 + a * 0.7) * 0.18;
        const roll = Math.sin(t * 0.23 + a * 0.9) * 0.22; // deg
        const breathe = Math.sin(t * 0.17 + a) * 0.006;

        // Dolly: -1 (below the fold) … 1 (above it), 0 when centred.
        const d = clamp((r.top + r.height / 2 - vh / 2) / ((vh + r.height) / 2));

        if (s.stage) {
          const push = 1.12 + 0.07 * (1 - d) * 0.5; // pushes in as it rises
          const tx = -s.lx * 1.4 + hx * 0.8;
          const ty = d * 3.2 - s.ly * 1.1 + hy * 0.8;
          s.img.style.transform = `translate3d(${tx.toFixed(3)}%, ${ty.toFixed(3)}%, 0) rotate(${(roll * 0.6).toFixed(3)}deg) scale(${(push + breathe).toFixed(4)})`;
        } else {
          // The card tilts towards the pointer…
          s.frame.style.transform = `perspective(900px) rotateX(${(-s.ly * 4).toFixed(3)}deg) rotateY(${(s.lx * 5).toFixed(3)}deg)`;
          // …and the picture pans the other way inside it, with depth.
          const tx = -s.lx * 2.6 + hx;
          const ty = -s.ly * 2.6 + d * 3 + hy;
          s.img.style.transform = `translate3d(${tx.toFixed(3)}%, ${ty.toFixed(3)}%, 0) rotate(${roll.toFixed(3)}deg) scale(${(1.15 + breathe).toFixed(4)})`;
        }
      });
      if (any) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const s = shots.find((x) => x.frame === e.target);
          if (s) s.visible = e.isIntersecting;
        }
        wake();
      },
      { rootMargin: "120px 0px" },
    );
    shots.forEach((s) => io.observe(s.frame));
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      for (const s of shots) {
        delete s.frame.dataset.camera;
        s.frame.style.removeProperty("transform");
        s.img.style.removeProperty("transform");
      }
    };
  }, []);

  return null;
}
