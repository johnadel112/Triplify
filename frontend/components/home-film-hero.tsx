"use client";

import { CabinToSkyFilmHero } from "@/components/ui/cabin-to-sky-film-hero";

/*
 * The component's own CSS asks for "Hanken Grotesk" and "Instrument Serif" by
 * family name. next/font renames families, so they come from Google Fonts
 * here; React hoists this stylesheet into <head>.
 */
const FONTS =
  "https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap";

export function HomeFilmHero() {
  return (
    <div
      className="w-full"
      style={{
        fontFamily: '"Hanken Grotesk", ui-sans-serif, system-ui, sans-serif',
      }}
    >
      <link rel="stylesheet" href={FONTS} precedence="default" />
      <CabinToSkyFilmHero />
    </div>
  );
}
