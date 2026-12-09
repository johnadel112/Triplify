import type { GeoPoint } from "./types";

/**
 * Coordinates for the airports in the official reference dataset (which has none) plus the two
 * airports used by the seat-picker demo. Public aerodrome reference points, rounded to 4 decimals.
 */
export const AIRPORT_COORDINATES: Record<string, GeoPoint> = {
  CAI: { code: "CAI", name: "Cairo", lat: 30.1219, lng: 31.4056 },
  DXB: { code: "DXB", name: "Dubai", lat: 25.2532, lng: 55.3657 },
  LHR: { code: "LHR", name: "London Heathrow", lat: 51.47, lng: -0.4543 },
  JFK: { code: "JFK", name: "New York JFK", lat: 40.6413, lng: -73.7781 },
  CDG: { code: "CDG", name: "Paris Charles de Gaulle", lat: 49.0097, lng: 2.5479 },
  HND: { code: "HND", name: "Tokyo Haneda", lat: 35.5494, lng: 139.7798 },
  RUH: { code: "RUH", name: "Riyadh", lat: 24.9576, lng: 46.6988 },
  FRA: { code: "FRA", name: "Frankfurt", lat: 50.0379, lng: 8.5622 },
  ATH: { code: "ATH", name: "Athens", lat: 37.9364, lng: 23.9445 },
  JTR: { code: "JTR", name: "Santorini", lat: 36.3992, lng: 25.4793 },
};

export function airportPoint(code: string): GeoPoint | undefined {
  return AIRPORT_COORDINATES[code.toUpperCase()];
}
