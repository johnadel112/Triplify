/**
 * Seat-map data shared by the picker, the window advisor and the 3D preview.
 * Kept independent of any one source so a provider such as Duffel or Amadeus can
 * replace the mock or Triplify data later: implement SeatMapProvider and map to SeatMap.
 */

export type SeatPosition = "window" | "middle" | "aisle";
export type CabinSide = "left" | "right";

export interface CabinLayout {
  /** Display name of the aircraft, e.g. "A320". */
  aircraft: string;
  /** Seat letters from the left side of the aircraft to the right, e.g. A–F. */
  columns: string[];
  /** Index into columns after which an aisle runs (A320 3-3: [2], after C). */
  aisleAfter: number[];
  /** Row numbers in order, e.g. 1–30. */
  rows: number[];
}

export interface SeatFlags {
  exitRow?: boolean;
  extraLegroom?: boolean;
  /** A window position with no window (wall only), e.g. 10A/10F on many A320s. */
  noWindow?: boolean;
}

export interface Seat {
  /** "12A": row number followed by the column letter. */
  id: string;
  row: number;
  letter: string;
  available: boolean;
  /** Seat fee; null when the source does not price seats. */
  price: number | null;
  currency: string;
  flags: SeatFlags;
}

export interface SeatMap {
  flightRef: string;
  layout: CabinLayout;
  seats: Seat[];
  source: "mock" | "triplify" | "duffel" | "amadeus";
}

export interface SeatMapProvider {
  getSeatMap(flightRef: string, signal?: AbortSignal): Promise<SeatMap>;
}

export interface GeoPoint {
  code: string;
  name: string;
  lat: number;
  lng: number;
}

/** What the window advisor needs about a flight. */
export interface RouteInfo {
  origin: GeoPoint;
  destination: GeoPoint;
  departureUtc: string;
  durationMinutes: number;
}

export function seatPosition(layout: CabinLayout, letter: string): SeatPosition {
  const index = layout.columns.indexOf(letter);
  if (index === 0 || index === layout.columns.length - 1) return "window";
  const besideAisle = layout.aisleAfter.some((a) => index === a || index === a + 1);
  return besideAisle ? "aisle" : "middle";
}

export function seatSide(layout: CabinLayout, letter: string): CabinSide {
  return layout.columns.indexOf(letter) < layout.columns.length / 2 ? "left" : "right";
}
