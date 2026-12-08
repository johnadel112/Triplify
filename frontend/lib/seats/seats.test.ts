import { describe, expect, it } from "vitest";
import { adviseWindow, recommendedSeats, regionName, sampleAt } from "./advisor";
import { bearing, interpolate } from "./geo";
import { A320_LAYOUT, MOCK_FLIGHTS, mockSeatMap } from "./mock-flights";
import { seatMapFromBackend } from "./from-backend";
import { seatPosition, seatSide, type RouteInfo } from "./types";

const route = (over: Partial<RouteInfo>): RouteInfo => ({
  origin: { code: "CAI", name: "Cairo", lat: 30.1219, lng: 31.4056 },
  destination: { code: "ATH", name: "Athens", lat: 37.9364, lng: 23.9445 },
  departureUtc: "2026-12-20T13:15:00Z",
  durationMinutes: 120,
  ...over,
});

describe("great-circle maths", () => {
  it("gives the expected initial bearing and end points", () => {
    expect(bearing(30.1219, 31.4056, 37.9364, 23.9445)).toBeCloseTo(323, -1); // Cairo -> Athens: north-west
    expect(bearing(0, 0, 10, 0)).toBeCloseTo(0, 5);
    expect(bearing(0, 0, 0, 10)).toBeCloseTo(90, 5);
    const start = interpolate(30, 31, 38, 24, 0);
    const end = interpolate(30, 31, 38, 24, 1);
    expect(start.lat).toBeCloseTo(30, 6);
    expect(end.lng).toBeCloseTo(24, 6);
  });
});

describe("sun position along the route", () => {
  it("puts the midday winter sun to the south, high in the sky", () => {
    // Heading due north at local noon in Cairo (about 10:00 UTC): sun behind, roughly south.
    const s = sampleAt(route({ destination: { code: "N", name: "N", lat: 40, lng: 31.4056 }, departureUtc: "2026-12-20T09:55:00Z" }), 0);
    expect(s.sunBearing).toBeGreaterThan(160);
    expect(s.sunBearing).toBeLessThan(200);
    expect(s.sunAltitude).toBeGreaterThan(30);
    expect(s.sunSide).toBe("behind");
  });

  it("puts the evening sun on the left when flying north-west in winter", () => {
    const s = sampleAt(route({}), 60);
    expect(s.relative).toBeLessThan(0);
    expect(s.sunSide).toBe("left");
  });

  it("names regions, most specific first", () => {
    expect(regionName(36.9, 25.2)).toBe("the Cyclades");
    expect(regionName(39, 25)).toBe("the Aegean");
    expect(regionName(34, 20)).toBe("the Mediterranean");
    expect(regionName(-30, 120)).toBe("");
  });
});

describe("window advisor", () => {
  it("finds the sunset on the Cairo-Athens sample flight and picks the left side", () => {
    const advice = adviseWindow(MOCK_FLIGHTS[1]);
    console.info(`${MOCK_FLIGHTS[1].ref}: ${advice.summary}`);
    expect(advice.events.some((e) => e.kind === "sunset")).toBe(true);
    expect(advice.side).toBe("left");
    expect(advice.summary).toMatch(/^Sit on the left \(A\): sunset/);
  });

  it("describes the Athens-Santorini sample flight", () => {
    const advice = adviseWindow(MOCK_FLIGHTS[0]);
    console.info(`${MOCK_FLIGHTS[0].ref}: ${advice.summary}`);
    expect(advice.summary).toMatch(/^Sit on the (left \(A\)|right \(F\))/);
    expect(advice.samples.length).toBeGreaterThanOrEqual(10);
  });

  it("recognises a night flight", () => {
    const advice = adviseWindow(route({ departureUtc: "2026-12-20T22:00:00Z" }));
    expect(advice.side).toBeNull();
    expect(advice.summary).toMatch(/Night flight/);
  });

  it("recommends only free window seats with a window on that side", () => {
    const map = mockSeatMap("mock-cai-ath");
    const picks = recommendedSeats(map.seats, map.layout, "left");
    expect([...picks].every((id) => id.endsWith("A"))).toBe(true);
    expect(picks.has("10A")).toBe(false);
    for (const id of picks) expect(map.seats.find((s) => s.id === id)?.available).toBe(true);
  });
});

describe("seat maps", () => {
  it("describes A320 positions and sides", () => {
    expect(seatPosition(A320_LAYOUT, "A")).toBe("window");
    expect(seatPosition(A320_LAYOUT, "B")).toBe("middle");
    expect(seatPosition(A320_LAYOUT, "C")).toBe("aisle");
    expect(seatPosition(A320_LAYOUT, "D")).toBe("aisle");
    expect(seatPosition(A320_LAYOUT, "F")).toBe("window");
    expect(seatSide(A320_LAYOUT, "C")).toBe("left");
    expect(seatSide(A320_LAYOUT, "D")).toBe("right");
  });

  it("generates the same 180-seat mock map every time, with flags", () => {
    const a = mockSeatMap("mock-ath-jtr");
    expect(a.seats).toHaveLength(180);
    expect(a).toEqual(mockSeatMap("mock-ath-jtr"));
    expect(a.seats.find((s) => s.id === "10F")?.flags.noWindow).toBe(true);
    expect(a.seats.find((s) => s.id === "11C")?.flags.exitRow).toBe(true);
    expect(a.seats.some((s) => !s.available)).toBe(true);
  });

  it("infers a layout from Triplify seat labels", () => {
    const map = seatMapFromBackend(
      {
        legIndex: 0,
        cabinClass: "economy",
        seats: [
          { seat: "1A", available: true, selected: false },
          { seat: "1B", available: false, selected: false },
          { seat: "1C", available: true, selected: false },
          { seat: "1D", available: false, selected: true },
          { seat: "2A", available: true, selected: false },
          { seat: "bad", available: true, selected: false },
        ],
      },
      "flight-1",
    );
    expect(map.layout.columns).toEqual(["A", "B", "C", "D"]);
    expect(map.layout.aisleAfter).toEqual([1]);
    expect(map.layout.rows).toEqual([1, 2]);
    expect(map.seats).toHaveLength(5);
    expect(map.seats.find((s) => s.id === "1D")?.available).toBe(true);
  });
});
