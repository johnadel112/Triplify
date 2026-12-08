import { describe, expect, it } from "vitest";
import { clampStand, photoColumns, photoSeatSpots, projectPhotoPoint, standAtFor } from "./cabin-photo";
import type { CabinLayout, Seat } from "./types";

const A320: CabinLayout = { aircraft: "A320", columns: ["A", "B", "C", "D", "E", "F"], aisleAfter: [2], rows: [1, 2, 3, 4, 5, 6, 7, 8] };
const seat = (row: number, letter: string): Seat => ({
  id: `${row}${letter}`,
  row,
  letter,
  available: true,
  price: null,
  currency: "USD",
  flags: {},
});
const seats = A320.rows.flatMap((r) => A320.columns.map((c) => seat(r, c)));

describe("cabin photo model", () => {
  it("puts the nearest seats either side of the aisle where the photo shows them", () => {
    // Measured in the photo: the aisle seats of the nearest row ahead.
    const c = projectPhotoPoint(-(0.48 * 1.5 + 0.5 + 0.24), 0);
    const d = projectPhotoPoint(-0.48, 0);
    expect(c.u).toBeCloseTo(0.678, 1);
    expect(d.u).toBeCloseTo(0.812, 1);
    expect(Math.abs(c.u - 0.678)).toBeLessThan(0.02);
    expect(Math.abs(d.u - 0.812)).toBeLessThan(0.02);
    expect(Math.abs(c.v - 0.615)).toBeLessThan(0.02);
  });

  it("looks forward for rows ahead and aft for rows behind", () => {
    expect(projectPhotoPoint(0, 3).u).toBeGreaterThan(0.7);
    expect(projectPhotoPoint(0, -4).u).toBeLessThan(0.3);
  });

  it("maps a 3-3 cabin onto the photo's two window-side blocks", () => {
    const { columns, usesMiddleBlock } = photoColumns(A320);
    expect(usesMiddleBlock).toBe(false);
    expect(columns.get("A")!.x).toBeLessThan(columns.get("C")!.x);
    expect(columns.get("D")!.x).toBeGreaterThan(1); // the photo's right block
  });

  it("labels the photo's rows with the flight's rows around where you stand", () => {
    const stand = standAtFor(A320, seat(4, "A"));
    const spots = photoSeatSpots(A320, seats, stand);
    const nearest = spots.filter((s) => s.photoRow === 0).map((s) => s.seat.row);
    expect(new Set(nearest)).toEqual(new Set([4]));
    expect(spots.some((s) => s.seat.row === 3 && s.photoRow === 1)).toBe(true); // ahead = lower row number
    expect(spots.every((s) => s.u >= 0 && s.u < 1 && s.v > 0.5 && s.v < 1)).toBe(true);
  });

  it("keeps the camera inside the cabin", () => {
    expect(clampStand(A320, -3)).toBe(1);
    expect(clampStand(A320, 99)).toBe(8);
  });
});
