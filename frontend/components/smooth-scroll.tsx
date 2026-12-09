"use client";

import "lenis/dist/lenis.css";
import { ReactLenis } from "lenis/react";
import { useSyncExternalStore, type ReactNode } from "react";

/*
 * Site-wide smooth scrolling (Lenis). Lenis keeps the browser's native
 * scroll position, so sticky elements, scroll-driven scenes (the home film
 * and its arrival) and getBoundingClientRect all keep working; it only
 * eases how wheel input reaches that position.
 *
 * - Off for visitors who ask for reduced motion.
 * - In-page links (#destinations) glide instead of jumping.
 * - Scrollable areas inside the page (tables, lists) scroll natively.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const reduced = usePrefersReducedMotion();
  if (reduced) return <>{children}</>;
  return (
    <ReactLenis
      root
      options={{
        autoRaf: true,
        // Lenis default is 0.1; higher follows the wheel more closely.
        lerp: 0.4,
        smoothWheel: true,
        anchors: true,
        allowNestedScroll: true,
      }}
    >
      {children}
    </ReactLenis>
  );
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** The server renders the smooth version; the browser corrects on hydration. */
function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}
