/**
 * FLT-28: airline moderators publish one seat map per cabin. The server needs
 * exactly one label per seat of the cabin's capacity, labels like "12C", and
 * no label shared with another cabin of the flight; it refuses changes once
 * seats are held or booked.
 */
import { apiRequest, jsonBody } from "./api";

export const SEAT_LABEL = /^[1-9][0-9]{0,2}[A-Z]$/;

/** Seat labels row by row: rows from `firstRow`, one seat per letter, `count` in total. */
export function generateSeatLabels(firstRow: number, letters: string, count: number): string[] {
  const columns = [...new Set(letters.toUpperCase().replace(/[^A-Z]/g, ""))];
  if (!columns.length || count < 1 || firstRow < 1) return [];
  const seats: string[] = [];
  for (let row = firstRow; seats.length < count && row <= 999; row += 1)
    for (const letter of columns) {
      if (seats.length === count) break;
      seats.push(`${row}${letter}`);
    }
  return seats;
}

/** Labels typed or pasted by the moderator, separated by commas, spaces or new lines. */
export function parseSeatList(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((label) => label.trim().toUpperCase())
    .filter(Boolean);
}

/** Problems that the server would reject, in the order a moderator should fix them. */
export function seatMapProblems(
  seats: string[],
  capacity: number,
  otherCabins: Record<string, string[]> = {},
): string[] {
  const problems: string[] = [];
  const invalid = seats.filter((s) => !SEAT_LABEL.test(s));
  if (invalid.length)
    problems.push(`Use a row number and a capital letter, like 12C: ${invalid.slice(0, 5).join(", ")}`);
  const seen = new Set<string>();
  const repeated = new Set(seats.filter((s) => (seen.has(s) ? true : (seen.add(s), false))));
  if (repeated.size) problems.push(`Each seat once: ${[...repeated].slice(0, 5).join(", ")}`);
  if (seats.length !== capacity)
    problems.push(`This cabin has ${capacity} seats; the map lists ${seats.length}.`);
  for (const [cabin, labels] of Object.entries(otherCabins)) {
    const shared = seats.filter((s) => labels.includes(s));
    if (shared.length)
      problems.push(`Already used in ${cabin}: ${shared.slice(0, 5).join(", ")}`);
  }
  return problems;
}

/** The first row after every row used by the other cabins, so maps run front to back. */
export function nextFreeRow(otherCabins: Record<string, string[]>): number {
  const rows = Object.values(otherCabins)
    .flat()
    .map((label) => Number.parseInt(label, 10))
    .filter(Number.isFinite);
  return rows.length ? Math.max(...rows) + 1 : 1;
}

/** Seats grouped by row number, for a compact preview grid. */
export function seatRows(seats: string[]): { row: number; seats: string[] }[] {
  const rows = new Map<number, string[]>();
  for (const seat of seats) {
    const row = Number.parseInt(seat, 10);
    if (!Number.isFinite(row)) continue;
    rows.set(row, [...(rows.get(row) ?? []), seat]);
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([row, list]) => ({ row, seats: list }));
}

export const seatMapApi = {
  save: (flightId: string, cabinClass: string, seats: string[]) =>
    apiRequest<{ cabinClass: string; seats: string[] }>(
      `/flights/${encodeURIComponent(flightId)}/seat-map`,
      { method: "PUT", ...jsonBody({ cabinClass, seats }) },
    ),
};
