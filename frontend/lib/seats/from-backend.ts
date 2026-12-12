import type { BookingSeatMap } from "../flights";
import type { CabinLayout, SeatMap } from "./types";
import { PLATFORM_CURRENCY } from "../bookings";

const LABEL = /^([1-9]\d{0,2})([A-Z])$/;

/**
 * Turns Triplify's seat list (labels plus availability, FLT-28) into a SeatMap.
 * The backend stores no aircraft layout or seat prices, so the layout is inferred from the
 * labels: letters in alphabetical order, with the aisle in the middle of the row.
 */
export function seatMapFromBackend(map: BookingSeatMap, flightRef: string, aircraft = "Aircraft"): SeatMap {
  const parsed = map.seats
    .map((s) => ({ ...s, match: LABEL.exec(s.seat) }))
    .filter((s): s is typeof s & { match: RegExpExecArray } => Boolean(s.match));
  const letters = [...new Set(parsed.map((s) => s.match[2]))].sort();
  const rows = [...new Set(parsed.map((s) => Number(s.match[1])))].sort((a, b) => a - b);
  const layout: CabinLayout = {
    aircraft,
    columns: letters,
    aisleAfter: letters.length > 2 ? [Math.ceil(letters.length / 2) - 1] : [],
    rows,
  };
  return {
    flightRef,
    layout,
    source: "triplify",
    seats: parsed.map((s) => ({
      id: s.seat,
      row: Number(s.match[1]),
      letter: s.match[2],
      // A seat this booking already holds stays selectable for it.
      available: s.available || s.selected,
      price: null,
      currency: PLATFORM_CURRENCY,
      flags: {},
    })),
  };
}
