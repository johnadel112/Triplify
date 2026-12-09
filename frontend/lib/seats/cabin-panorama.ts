import { seatPosition, seatSide, type CabinLayout, type Seat, type SeatPosition } from "./types";

/**
 * Which rendered seat view to show for a seat (tools/cabin renders them):
 * a 360° panorama from seated eye height in a modelled A320 cabin, one per
 * zone and position, all looking at the left-hand windows. Seats on the
 * right are shown mirrored, which is what that side of the cabin looks like.
 */

export type CabinZone = "business" | "extra" | "standard";

export interface SeatPanorama {
  src: string;
  zone: CabinZone;
  position: SeatPosition;
  /** True for right-hand seats: the left-side render is shown mirrored. */
  mirror: boolean;
}

/**
 * A row is premium (business) when it has no middle seats although the
 * cabin's columns would allow them, e.g. A320 business sold as 2-2 (A, C, D, F).
 */
export function rowZone(layout: CabinLayout, seats: Seat[], row: number): CabinZone {
  const rowSeats = seats.filter((s) => s.row === row);
  if (rowSeats.some((s) => s.flags.extraLegroom || s.flags.exitRow)) return "extra";
  const hasMiddleColumns = layout.columns.some((c) => seatPosition(layout, c) === "middle");
  const hasMiddleSeats = rowSeats.some((s) => seatPosition(layout, s.letter) === "middle");
  if (hasMiddleColumns && rowSeats.length > 0 && !hasMiddleSeats) return "business";
  return "standard";
}

export function seatPanorama(layout: CabinLayout, seats: Seat[], seat: Seat): SeatPanorama {
  const zone = rowZone(layout, seats, seat.row);
  let position = seatPosition(layout, seat.letter);
  if (zone === "business" && position === "middle") position = "aisle"; // 2-2 has none
  return {
    src: `/cabin/${zone}-${position}.webp`,
    zone,
    position,
    mirror: seatSide(layout, seat.letter) === "right",
  };
}

/** The first and last row of the run of rows in the same zone as `row`. */
export function zoneRows(layout: CabinLayout, seats: Seat[], row: number): [number, number] {
  const zone = rowZone(layout, seats, row);
  const index = layout.rows.indexOf(row);
  let first = index;
  let last = index;
  while (first > 0 && rowZone(layout, seats, layout.rows[first - 1]) === zone) first--;
  while (last < layout.rows.length - 1 && rowZone(layout, seats, layout.rows[last + 1]) === zone) last++;
  return [layout.rows[first], layout.rows[last]];
}

export const ZONE_LABEL: Record<CabinZone, string> = {
  business: "Business",
  extra: "Extra legroom",
  standard: "Economy",
};
