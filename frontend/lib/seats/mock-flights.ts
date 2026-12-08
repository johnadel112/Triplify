import { airportPoint } from "./airports";
import type { CabinLayout, RouteInfo, Seat, SeatMap, SeatMapProvider } from "./types";

/**
 * Sample data for the seat-picker MVP (FLT-28 bonus). Replace with a real provider
 * (Triplify's own seat map, Duffel or Amadeus) by implementing SeatMapProvider.
 */

export interface MockFlight extends RouteInfo {
  ref: string;
  flightNumber: string;
  airline: string;
  aircraft: "A320";
}

export const A320_LAYOUT: CabinLayout = {
  aircraft: "A320",
  columns: ["A", "B", "C", "D", "E", "F"],
  aisleAfter: [2],
  rows: Array.from({ length: 30 }, (_, i) => i + 1),
};

const point = (code: string) => {
  const found = airportPoint(code);
  if (!found) throw new Error(`Unknown airport ${code}`);
  return found;
};

export const MOCK_FLIGHTS: MockFlight[] = [
  {
    ref: "mock-ath-jtr",
    flightNumber: "TP 412",
    airline: "Triplify Air (sample)",
    aircraft: "A320",
    origin: point("ATH"),
    destination: point("JTR"),
    departureUtc: "2026-12-20T14:35:00Z",
    durationMinutes: 45,
  },
  {
    ref: "mock-cai-ath",
    flightNumber: "TP 208",
    airline: "Triplify Air (sample)",
    aircraft: "A320",
    origin: point("CAI"),
    destination: point("ATH"),
    departureUtc: "2026-12-20T13:15:00Z",
    durationMinutes: 120,
  },
];

/** Small deterministic generator so every visit shows the same taken seats. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export function mockSeatMap(ref: string): SeatMap {
  const random = seeded(ref);
  const seats: Seat[] = [];
  for (const row of A320_LAYOUT.rows) {
    for (const letter of A320_LAYOUT.columns) {
      const exitRow = row === 11 || row === 12;
      const extraLegroom = row === 1 || exitRow;
      const window = letter === "A" || letter === "F";
      const aisle = letter === "C" || letter === "D";
      const base = row <= 5 ? 22 : extraLegroom ? 28 : window ? 14 : aisle ? 12 : 8;
      seats.push({
        id: `${row}${letter}`,
        row,
        letter,
        available: random() > 0.38,
        price: base,
        currency: "EUR",
        flags: {
          exitRow: exitRow || undefined,
          extraLegroom: extraLegroom || undefined,
          noWindow: row === 10 && window ? true : undefined,
        },
      });
    }
  }
  return { flightRef: ref, layout: A320_LAYOUT, seats, source: "mock" };
}

export const mockSeatProvider: SeatMapProvider = {
  async getSeatMap(ref) {
    if (!MOCK_FLIGHTS.some((f) => f.ref === ref)) throw new Error(`Unknown mock flight ${ref}`);
    return mockSeatMap(ref);
  },
};
