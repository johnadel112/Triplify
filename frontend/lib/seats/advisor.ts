import SunCalc from "suncalc";
import { angleDiff, bearing, interpolate, normalizeBearing } from "./geo";
import type { CabinLayout, CabinSide, RouteInfo, Seat } from "./types";
import { seatPosition, seatSide } from "./types";

export interface RouteSample {
  /** Minutes after take-off. */
  minute: number;
  lat: number;
  lng: number;
  /** Aircraft heading, degrees clockwise from north. */
  heading: number;
  /** Sun compass bearing and altitude above the horizon, in degrees. */
  sunBearing: number;
  sunAltitude: number;
  /** Sun direction relative to the nose: negative = left side, positive = right side. */
  relative: number;
  sunSide: CabinSide | "ahead" | "behind";
}

export interface SunEvent {
  kind: "sunset" | "sunrise";
  minute: number;
  side: CabinSide | "ahead" | "behind";
  region: string;
}

export interface WindowAdvice {
  side: CabinSide | null;
  summary: string;
  events: SunEvent[];
  samples: RouteSample[];
}

const SAMPLE_MINUTES = 5;

/** Named areas used to describe where an event happens; the first match wins (most specific first). */
const REGIONS: { name: string; lat: [number, number]; lng: [number, number] }[] = [
  { name: "the Cyclades", lat: [36.3, 37.8], lng: [24.2, 26.2] },
  { name: "Crete", lat: [34.8, 35.7], lng: [23.4, 26.4] },
  { name: "the Aegean", lat: [35.8, 41], lng: [22.6, 28.2] },
  { name: "the Nile Delta", lat: [30, 31.7], lng: [29.5, 32.5] },
  { name: "the Sinai", lat: [27.5, 31.3], lng: [32.5, 35] },
  { name: "the Red Sea", lat: [12.5, 28], lng: [32.5, 43.5] },
  { name: "the Arabian Desert", lat: [16, 32], lng: [35, 56] },
  { name: "the Persian Gulf", lat: [24, 30.5], lng: [48, 56.5] },
  { name: "the Alps", lat: [44, 48], lng: [5, 16] },
  { name: "the English Channel", lat: [49.3, 51.2], lng: [-5.5, 2] },
  { name: "the Mediterranean", lat: [30, 44.5], lng: [-6, 36] },
  { name: "the Sahara", lat: [15, 30], lng: [-17, 32] },
  { name: "the Atlantic", lat: [10, 60], lng: [-70, -10] },
  { name: "Europe", lat: [36, 71], lng: [-10, 40] },
];

export function regionName(lat: number, lng: number): string {
  return REGIONS.find((r) => lat >= r.lat[0] && lat <= r.lat[1] && lng >= r.lng[0] && lng <= r.lng[1])?.name ?? "";
}

function sideOf(relative: number): RouteSample["sunSide"] {
  if (Math.abs(relative) <= 15) return "ahead";
  if (Math.abs(relative) >= 165) return "behind";
  return relative < 0 ? "left" : "right";
}

/** Sun and heading at a moment of the flight (minute after take-off). */
export function sampleAt(route: RouteInfo, minute: number): RouteSample {
  const { origin: o, destination: d } = route;
  const f = route.durationMinutes ? Math.min(1, Math.max(0, minute / route.durationMinutes)) : 0;
  const here = interpolate(o.lat, o.lng, d.lat, d.lng, f);
  // Heading: towards a point slightly ahead on the great circle (or from slightly behind at the end).
  const ahead = interpolate(o.lat, o.lng, d.lat, d.lng, Math.min(1, f + 0.01));
  const behind = interpolate(o.lat, o.lng, d.lat, d.lng, Math.max(0, f - 0.01));
  const heading =
    f < 0.99 ? bearing(here.lat, here.lng, ahead.lat, ahead.lng) : bearing(behind.lat, behind.lng, here.lat, here.lng);
  const when = new Date(Date.parse(route.departureUtc) + minute * 60000);
  const sun = SunCalc.getPosition(when, here.lat, here.lng);
  // SunCalc's azimuth is measured from south towards west; turn it into a compass bearing.
  const sunBearing = normalizeBearing((sun.azimuth * 180) / Math.PI + 180);
  const sunAltitude = (sun.altitude * 180) / Math.PI;
  const relative = angleDiff(sunBearing, heading);
  return { minute, lat: here.lat, lng: here.lng, heading, sunBearing, sunAltitude, relative, sunSide: sideOf(relative) };
}

export function sampleRoute(route: RouteInfo, stepMinutes = SAMPLE_MINUTES): RouteSample[] {
  const samples: RouteSample[] = [];
  for (let m = 0; m < route.durationMinutes; m += stepMinutes) samples.push(sampleAt(route, m));
  samples.push(sampleAt(route, route.durationMinutes));
  return samples;
}

/** How good the light is on the side facing the sun: golden hour beats bright midday, night is nothing. */
function lightScore(altitude: number) {
  if (altitude < -6) return 0;
  if (altitude <= 8) return 3; // sunrise/sunset glow
  if (altitude <= 30) return 1.2;
  return 0.6;
}

function whenPhrase(minute: number, duration: number) {
  const fromLanding = Math.round(duration - minute);
  const fromTakeoff = Math.round(minute);
  const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
  if (fromLanding <= duration / 2) return fromLanding <= 3 ? "just before landing" : `about ${round5(fromLanding)} min before landing`;
  return fromTakeoff <= 3 ? "just after take-off" : `about ${round5(fromTakeoff)} min after take-off`;
}

/**
 * Decide which window side gets the sun or the better light, and when.
 * Left = seat A side, right = seat F side (looking towards the nose).
 */
export function adviseWindow(route: RouteInfo): WindowAdvice {
  const samples = sampleRoute(route);
  const events: SunEvent[] = [];
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1];
    const b = samples[i];
    if ((a.sunAltitude > 0) === (b.sunAltitude > 0)) continue;
    // Linear estimate of the crossing time between the two samples.
    const t = a.sunAltitude / (a.sunAltitude - b.sunAltitude);
    const minute = a.minute + t * (b.minute - a.minute);
    const at = sampleAt(route, minute);
    events.push({ kind: a.sunAltitude > 0 ? "sunset" : "sunrise", minute, side: at.sunSide, region: regionName(at.lat, at.lng) });
  }

  const score = { left: 0, right: 0 };
  for (const s of samples) {
    if (s.sunSide === "left" || s.sunSide === "right") score[s.sunSide] += lightScore(s.sunAltitude);
  }
  const best: CabinSide | null =
    score.left === 0 && score.right === 0 ? null : score.left >= score.right ? "left" : "right";
  const label = (side: CabinSide) => (side === "left" ? "left (A)" : "right (F)");
  const event = events.find((e) => e.side === "left" || e.side === "right");

  let summary: string;
  if (event && (event.side === "left" || event.side === "right")) {
    const where = event.region ? ` over ${event.region}` : "";
    summary = `Sit on the ${label(event.side)}: ${event.kind}${where} ${whenPhrase(event.minute, route.durationMinutes)}.`;
    return { side: event.side, summary, events, samples };
  }
  if (!best) {
    const night = samples.every((s) => s.sunAltitude < -6);
    summary = night
      ? "Night flight: no sunlight on either side. Any window shows the night sky and city lights."
      : "The sun stays ahead of or behind the aircraft, so both sides get similar light.";
    return { side: null, summary, events, samples };
  }
  const golden = samples.some((s) => s.sunSide === best && s.sunAltitude > -6 && s.sunAltitude <= 8);
  const other = best === "left" ? "right" : "left";
  summary = golden
    ? `Sit on the ${label(best)}: low golden light on that side for much of the flight.`
    : `Sit on the ${label(best)} for sunlit views; the ${other} side stays in the shade.`;
  return { side: best, summary, events, samples };
}

/** Window seats on the recommended side that are free and actually have a window. */
export function recommendedSeats(seats: Seat[], layout: CabinLayout, side: CabinSide | null): Set<string> {
  if (!side) return new Set();
  return new Set(
    seats
      .filter(
        (s) =>
          s.available &&
          !s.flags.noWindow &&
          seatPosition(layout, s.letter) === "window" &&
          seatSide(layout, s.letter) === side,
      )
      .map((s) => s.id),
  );
}
