import { describe, expect, it } from "vitest";
import { rowZone, seatPanorama, zoneRows } from "./cabin-panorama";
import type { CabinLayout, Seat } from "./types";

const A320: CabinLayout = { aircraft: "A320", columns: ["A", "B", "C", "D", "E", "F"], aisleAfter: [2], rows: [1, 2, 3, 4, 5, 6, 7, 8] };
const seat = (row: number, letter: string, flags: Seat["flags"] = {}): Seat => ({
  id: `${row}${letter}`,
  row,
  letter,
  available: true,
  price: null,
  currency: "USD",
  flags,
});
// Rows 1–2 business 2-2, row 5 an exit row, the rest economy 3-3.
const seats = A320.rows.flatMap((r) =>
  (r <= 2 ? ["A", "C", "D", "F"] : A320.columns).map((c) => seat(r, c, r === 5 ? { exitRow: true, extraLegroom: true } : {})),
);
const find = (id: string) => seats.find((s) => s.id === id)!;

describe("seat panoramas", () => {
  it("tells business, extra-legroom and economy rows apart", () => {
    expect(rowZone(A320, seats, 1)).toBe("business");
    expect(rowZone(A320, seats, 5)).toBe("extra");
    expect(rowZone(A320, seats, 7)).toBe("standard");
  });

  it("picks the view for the zone and position, mirrored on the right", () => {
    expect(seatPanorama(A320, seats, find("7A"))).toMatchObject({ src: "/cabin/standard-window.webp", mirror: false });
    expect(seatPanorama(A320, seats, find("7E"))).toMatchObject({ src: "/cabin/standard-middle.webp", mirror: true });
    expect(seatPanorama(A320, seats, find("5C"))).toMatchObject({ src: "/cabin/extra-aisle.webp", mirror: false });
    expect(seatPanorama(A320, seats, find("2D"))).toMatchObject({ src: "/cabin/business-aisle.webp", mirror: true });
  });

  it("finds the run of rows in a zone", () => {
    expect(zoneRows(A320, seats, 2)).toEqual([1, 2]);
    expect(zoneRows(A320, seats, 5)).toEqual([5, 5]);
    expect(zoneRows(A320, seats, 7)).toEqual([6, 8]);
    expect(zoneRows(A320, seats, 3)).toEqual([3, 4]);
  });
});
