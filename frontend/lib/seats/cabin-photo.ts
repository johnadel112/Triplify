import type { CabinLayout, Seat } from "./types";

/*
 * Where each seat sits in the 360° cabin photograph
 * (public/panoramas/cabin-787.jpg: ANA's first Boeing 787-8, JA801A,
 * 3-3-3 economy, Masakazu Matsumoto, CC BY 2.0).
 *
 * The photo is an equirectangular panorama: u (0..1) runs once round the
 * horizon, v (0..1) from straight up to straight down. Its centre (u 0.5)
 * faces the left-hand wall; forward along the cabin is u ≈ 0.745.
 *
 * Seats are placed with a small model of the cabin fitted to the photo by
 * hand: the camera stands in the left aisle, 0.42 m above the tops of the
 * seat backs; the nearest seat backs ahead are 1.1 m in front of it and rows
 * are 0.853 m apart. Seats are 0.48 m wide and aisles 0.5 m. The model puts
 * the near seats within about 2 % of the photo's width; the outer-left seats
 * get a small correction the model alone misses (the stitching bends there).
 */

const SEAT_W = 0.48;
const AISLE_W = 0.5;
const FIRST_ROW_AHEAD = 1.1; // metres from the camera to the nearest seat backs ahead
const ROW_PITCH = 0.853;
const EYE_ABOVE_HEADRESTS = 0.42;
const FORWARD_OFFSET = -1.8; // degrees: forward is u 0.745, not exactly 0.75
const OUTER_LEFT_SHIFT = -0.02; // u, for the two seats nearest the left windows

/** Rows of the photo a seat can be shown in: n > 0 ahead, n < 0 behind. */
export const PHOTO_ROWS = { ahead: 5, behind: -6 } as const;

/** Lateral position (m, + towards the right wall) of the photo's 3-3-3 seats. */
const outerAisleSeat = SEAT_W * 1.5 + AISLE_W + SEAT_W / 2;
const PHOTO_BLOCKS: number[][] = [
  [-(outerAisleSeat + 2 * SEAT_W), -(outerAisleSeat + SEAT_W), -outerAisleSeat], // A B C
  [-SEAT_W, 0, SEAT_W], // D E F
  [outerAisleSeat, outerAisleSeat + SEAT_W, outerAisleSeat + 2 * SEAT_W], // G H K
];
const CAMERA_X = -(SEAT_W * 1.5 + AISLE_W / 2); // centre of the left aisle

/** Photo coordinates of a point at lateral x (m), n rows ahead of the camera. */
export function projectPhotoPoint(x: number, n: number) {
  const ahead = FIRST_ROW_AHEAD + n * ROW_PITCH;
  const towardsLeftWall = CAMERA_X - x;
  const angle = Math.atan2(ahead, towardsLeftWall) + (FORWARD_OFFSET * Math.PI) / 180;
  const u = (((angle / (2 * Math.PI) + 0.5) % 1) + 1) % 1;
  const distance = Math.hypot(towardsLeftWall, ahead);
  const v = 0.5 + Math.atan2(EYE_ABOVE_HEADRESTS, distance) / Math.PI;
  return { u, v, distance };
}

/** The flight's seat blocks, split at its aisles (e.g. 3-3: [[A,B,C],[D,E,F]]). */
function blocksOf(layout: CabinLayout) {
  const blocks: string[][] = [[]];
  layout.columns.forEach((letter, i) => {
    blocks[blocks.length - 1].push(letter);
    if (layout.aisleAfter.includes(i)) blocks.push([]);
  });
  return blocks.filter((b) => b.length);
}

/**
 * Lateral photo position for each of the flight's seat letters. The flight's
 * blocks take the photo's blocks: three blocks map one to one; two take the
 * window-side blocks (the photo's middle block is left unmarked); one takes
 * the left block. A block wider than three seats is spaced to fit.
 */
export function photoColumns(layout: CabinLayout) {
  const blocks = blocksOf(layout);
  const target =
    blocks.length >= 3 ? [0, 1, 2] : blocks.length === 2 ? [0, 2] : [0];
  const columns = new Map<string, { x: number; outerLeft: boolean }>();
  blocks.slice(0, target.length).forEach((block, b) => {
    const photo = PHOTO_BLOCKS[target[b]];
    const centre = photo[1];
    const step = SEAT_W * Math.min(1, 3 / block.length);
    block.forEach((letter, i) => {
      const x = centre + (i - (block.length - 1) / 2) * step;
      columns.set(letter, { x, outerLeft: target[b] === 0 && i < block.length - 1 });
    });
  });
  return { columns, usesMiddleBlock: blocks.length >= 3, blocks: blocks.length };
}

export interface PhotoSeatSpot {
  seat: Seat;
  u: number;
  v: number;
  /** Marker size in CSS pixels at the default zoom, larger for nearer seats. */
  size: number;
  /** Photo row: > 0 ahead of the camera, < 0 behind. */
  photoRow: number;
}

/**
 * Seats of the flight placed on the photo, with the camera standing at the
 * row whose index is `standAt` (index into layout.rows). Rows ahead of it
 * (towards the nose, lower row numbers) are photo rows n = 0, 1, 2…; rows
 * behind it are n = -1, -2… Only rows the photo shows clearly are placed.
 */
export function photoSeatSpots(layout: CabinLayout, seats: Seat[], standAt: number): PhotoSeatSpot[] {
  const { columns } = photoColumns(layout);
  const byId = new Map(seats.map((s) => [s.id, s]));
  const spots: PhotoSeatSpot[] = [];
  for (let n: number = PHOTO_ROWS.behind; n <= PHOTO_ROWS.ahead; n += 1) {
    // The two rows beside the camera are seen from right above: skip them.
    if (n === -1 || n === -2) continue;
    const index = standAt - 1 - n;
    if (index < 0 || index >= layout.rows.length) continue;
    const row = layout.rows[index];
    for (const letter of layout.columns) {
      const seat = byId.get(`${row}${letter}`);
      const column = columns.get(letter);
      if (!seat || !column) continue;
      const point = projectPhotoPoint(column.x, n);
      const u = column.outerLeft && n >= 0 ? point.u + OUTER_LEFT_SHIFT : point.u;
      spots.push({
        seat,
        u,
        v: point.v,
        size: Math.round(Math.max(12, Math.min(34, 30 / point.distance))),
        photoRow: n,
      });
    }
  }
  return spots;
}

/** Where to stand so a seat's row is the nearest clear row ahead (n = 0). */
export function standAtFor(layout: CabinLayout, seat: Seat | null) {
  const index = seat ? layout.rows.indexOf(seat.row) : 0;
  return clampStand(layout, Math.max(0, index) + 1);
}

/** Keep the camera inside the cabin: from just behind row 1 to the last row. */
export function clampStand(layout: CabinLayout, standAt: number) {
  return Math.max(1, Math.min(layout.rows.length, standAt));
}
