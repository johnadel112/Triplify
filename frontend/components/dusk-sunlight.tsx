"use client";

import { useEffect, useRef } from "react";

/*
 * "Sunlight" for the dusk background below the hero (.home-dusk).
 *
 * A tiny aircraft flies after the cursor, in a faint warm glow. It keeps a
 * little behind and to the side of the pointer (never over what you are
 * about to click), turns to face where it is going and narrows slightly in
 * a turn, as if banking. Both live inside .home-dusk and are clipped to it,
 * so they never reach the hero. The glow and the aircraft are painted once
 * and only moved with transforms, so following the cursor costs no repaint;
 * the position eases towards the pointer (lerp ≈ 0.12 per 60 Hz frame,
 * time-based) so it lags and drifts rather than snapping.
 *
 * Cards catch the light: the hovered card gets the cursor's position (as
 * --mx/--my, relative to the card) for a faint warm sheen; its photo
 * brightens in CSS.
 *
 * Only for a fine pointer that can hover, and never under reduced motion.
 * No React state changes while the pointer moves.
 */

const LERP = 0.12; // per 60 Hz frame
const TURN = 0.14; // heading, per 60 Hz frame
const OFFSET_X = 22; // the aircraft keeps this far right of / below
const OFFSET_Y = 20; //   the pointer, clear of its tip
const CARDS = ".destination-image, .considered-photo, .search-entry";

export function DuskSunlight() {
  const layerRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const planeLayerRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const glow = glowRef.current;
    const planeLayer = planeLayerRef.current;
    const plane = planeRef.current;
    const area = layer?.parentElement;
    if (!layer || !glow || !planeLayer || !plane || !area) return;
    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!canHover.matches || reduced.matches) return;

    // Pointer target (viewport coordinates) and the glow's eased position.
    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    let heading = 0; // degrees, 0 = flying right
    let goal = 0;
    let bank = 0;
    let seen = false;
    let raf = 0;
    let last = 0;

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      const k = 1 - Math.pow(1 - LERP, dt * 60);
      const dx = (tx - x) * k;
      const dy = (ty - y) * k;
      x += dx;
      y += dy;
      // Face the direction of travel once it is really moving; keep the
      // last heading when it comes to rest.
      if (Math.hypot(dx, dy) / dt > 60) goal = (Math.atan2(dy, dx) * 180) / Math.PI;
      const turn = ((goal - heading + 540) % 360) - 180; // shortest way round
      const step = turn * (1 - Math.pow(1 - TURN, dt * 60));
      heading += step;
      // Banking: the faster it turns, the narrower its wings look.
      const roll = Math.min(0.38, Math.abs(step / dt) * 0.0011);
      bank += (roll - bank) * k;
      // The layers scroll with the page: place both in their coordinates.
      const box = area.getBoundingClientRect();
      const px = (x - box.left).toFixed(1);
      const py = (y - box.top).toFixed(1);
      glow.style.transform = `translate3d(${px}px, ${py}px, 0)`;
      plane.style.transform = `translate3d(${px}px, ${py}px, 0) rotate(${heading.toFixed(1)}deg) scale(1, ${(1 - bank).toFixed(3)})`;
      if (
        Math.abs(tx - x) > 0.3 ||
        Math.abs(ty - y) > 0.3 ||
        Math.abs(turn) > 0.2 ||
        bank > 0.002
      )
        raf = requestAnimationFrame(frame);
      else last = 0;
    };
    const wake = () => {
      if (!raf && seen) raf = requestAnimationFrame(frame);
    };

    let card: HTMLElement | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      tx = e.clientX + OFFSET_X;
      ty = e.clientY + OFFSET_Y;
      if (!seen) {
        // First sight: start the glow where the pointer is, then fade it in.
        x = tx;
        y = ty;
        seen = true;
      }
      layer.dataset.lit = "";
      planeLayer.dataset.lit = "";
      wake();

      // The card under the pointer catches the light where the pointer is.
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>(CARDS) : null;
      const over = target && area.contains(target) ? target : null;
      if (card && card !== over) card.removeAttribute("data-sunlit");
      card = over;
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(0)}px`);
        card.style.setProperty("--my", `${(e.clientY - r.top).toFixed(0)}px`);
        card.dataset.sunlit = "";
      }
    };
    const onLeave = () => {
      delete layer.dataset.lit;
      delete planeLayer.dataset.lit;
      if (card) card.removeAttribute("data-sunlit");
      card = null;
    };
    const onEnter = () => {
      if (!seen) return;
      layer.dataset.lit = "";
      planeLayer.dataset.lit = "";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", wake, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    document.documentElement.addEventListener("mouseenter", onEnter);
    window.addEventListener("blur", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", wake);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      document.documentElement.removeEventListener("mouseenter", onEnter);
      window.removeEventListener("blur", onLeave);
      if (card) card.removeAttribute("data-sunlit");
    };
  }, []);

  return (
    <>
      <div className="dusk-sunlight" ref={layerRef} aria-hidden="true">
        <div className="dusk-sunlight-glow" ref={glowRef} />
      </div>
      <div className="dusk-plane-layer" ref={planeLayerRef} aria-hidden="true">
        <div className="dusk-plane" ref={planeRef}>
          <Airliner />
        </div>
      </div>
    </>
  );
}

/* A small airliner seen from above, nose to the right (0°): swept wings,
   engine pods, tailplane and a hint of the cockpit glazing. Cream in the
   page's palette, the wings a shade warmer so the outline reads at 26 px. */
function Airliner() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" focusable="false">
      <defs>
        <linearGradient id="dusk-plane-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff8ee" />
          <stop offset="1" stopColor="#e9d8c2" />
        </linearGradient>
      </defs>
      {/* wings and tailplane */}
      <path
        fill="#ead6bb"
        d="M18.6 14.7 11.9 3.4c-.2-.3-.5-.4-.8-.4H9.9l2.9 11.7ZM18.6 17.3l-6.7 11.3c-.2.3-.5.4-.8.4H9.9l2.9-11.7ZM6.9 14.8 4.3 10.1c-.1-.2-.3-.3-.5-.3H3l1.1 5ZM6.9 17.2l-2.6 4.7c-.1.2-.3.3-.5.3H3l1.1-5Z"
      />
      {/* engine pods */}
      <rect x="13.6" y="9.6" width="3.6" height="1.6" rx=".8" fill="#d9c2a3" />
      <rect x="13.6" y="20.8" width="3.6" height="1.6" rx=".8" fill="#d9c2a3" />
      {/* fuselage */}
      <path
        fill="url(#dusk-plane-body)"
        d="M3.2 16c0-.9.5-1.4 1.4-1.4H25c2.6 0 4.6.6 4.6 1.4s-2 1.4-4.6 1.4H4.6c-.9 0-1.4-.5-1.4-1.4Z"
      />
      {/* cockpit glazing */}
      <path fill="#7a5a43" d="M27.2 15.2c.9.1 1.6.4 1.8.8h-1.8Z" opacity=".75" />
    </svg>
  );
}
