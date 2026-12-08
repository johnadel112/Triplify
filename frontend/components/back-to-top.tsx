"use client";
import { ArrowUp } from "lucide-react";
import { useLenis } from "lenis/react";

/* Back to the top, through Lenis where the page scrolls with it (so the two
   never fight over the scroll position), natively elsewhere. */
export function BackToTop() {
  const lenis = useLenis();
  return (
    <button
      type="button"
      className="footer-top"
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (lenis) lenis.scrollTo(0, { immediate: reduce });
        else window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      }}
    >
      <span className="footer-top-icon" aria-hidden="true">
        <ArrowUp size={18} strokeWidth={1.75} />
      </span>
      Back to top
    </button>
  );
}
