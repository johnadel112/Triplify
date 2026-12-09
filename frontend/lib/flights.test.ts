import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ageOn,
  criteriaToQuery,
  dayOffset,
  DEFAULT_CRITERIA,
  estimateTotal,
  flightsApi,
  formatDuration,
  parseCriteria,
  passengerList,
  validateCriteria,
  validatePassengers,
  type FlightSearchCriteria,
  type PassengerInput,
} from "./flights";

const criteria = (over: Partial<FlightSearchCriteria> = {}): FlightSearchCriteria => ({
  ...DEFAULT_CRITERIA,
  origin: "CAI",
  destination: "LHR",
  date: "2026-12-19",
  ...over,
});

const passenger = (over: Partial<PassengerInput> = {}): PassengerInput => ({
  type: "adult",
  firstName: "Amira",
  lastName: "Hassan",
  dateOfBirth: "1990-05-01",
  passportNumber: "A1234567",
  extraBags: 0,
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("search criteria in the URL (FLT-11, FLT-12, FLT-15)", () => {
  it("round-trips through the query string and drops defaults", () => {
    const c = criteria({ returnDate: "2026-12-26", adults: 2, infants: 1, maxPrice: 500, sortBy: "duration" });
    const query = criteriaToQuery(c);
    expect(query).not.toContain("cabinClass");
    expect(query).not.toContain("page");
    expect(parseCriteria(new URLSearchParams(query))).toEqual({ ...c, minPrice: undefined });
  });

  it("ignores malformed values instead of trusting them", () => {
    const parsed = parseCriteria(
      new URLSearchParams("origin=cairo&destination=lhr&date=19/12&cabinClass=$where&adults=0&infants=-1&sortBy=x&minPrice=-5"),
    );
    expect(parsed).toMatchObject({
      origin: "",
      destination: "LHR",
      date: "",
      cabinClass: "economy",
      adults: 1,
      infants: 0,
      sortBy: "price",
      minPrice: undefined,
    });
  });

  it("checks airports, dates, passenger mix and price range like the backend", () => {
    expect(validateCriteria(criteria(), "2026-12-01")).toEqual({});
    expect(validateCriteria(criteria({ destination: "CAI" }), "2026-12-01").destination).toBeDefined();
    expect(validateCriteria(criteria({ date: "2026-11-30" }), "2026-12-01").date).toMatch(/past/);
    expect(validateCriteria(criteria({ returnDate: "2026-12-18" }), "2026-12-01").returnDate).toBeDefined();
    expect(validateCriteria(criteria({ returnDate: "" }), "2026-12-01").returnDate).toBeDefined();
    expect(validateCriteria(criteria({ adults: 1, infants: 2 }), "2026-12-01").passengers).toMatch(/infant/);
    expect(validateCriteria(criteria({ adults: 5, children: 5 }), "2026-12-01").passengers).toMatch(/9/);
    expect(validateCriteria(criteria({ minPrice: 600, maxPrice: 100 }), "2026-12-01").price).toBeDefined();
  });

  it("lists one passenger form per traveler, adults first", () => {
    expect(passengerList({ adults: 2, children: 1, infants: 1 })).toEqual(["adult", "adult", "child", "infant"]);
  });
});

describe("passenger details (FLT-19)", () => {
  const travel = new Date("2026-12-19T00:00:00Z");

  it("accepts a complete adult", () => {
    expect(validatePassengers([passenger()], travel, 2)).toEqual({});
  });

  it("requires names and a passport/ID number", () => {
    const errors = validatePassengers([passenger({ firstName: " ", passportNumber: "" })], travel, 2);
    expect(Object.keys(errors).sort()).toEqual(["0.firstName", "0.passportNumber"]);
  });

  it("checks the age matches the passenger type on the travel date", () => {
    expect(validatePassengers([passenger({ dateOfBirth: "2020-01-01" })], travel, 2)["0.dateOfBirth"]).toMatch(/12/);
    expect(validatePassengers([passenger({ type: "child", dateOfBirth: "2025-06-01" })], travel, 2)["0.dateOfBirth"]).toMatch(/2–11/);
    expect(validatePassengers([passenger({ type: "infant", dateOfBirth: "2025-06-01" })], travel, 2)).toEqual({});
    expect(ageOn("2014-12-20", travel)).toBe(11);
    expect(ageOn("2014-12-19", travel)).toBe(12);
  });

  it("respects the airline's extra-bag rules (FLT-08)", () => {
    expect(validatePassengers([passenger({ extraBags: 3 })], travel, 2)["0.extraBags"]).toMatch(/2/);
    expect(validatePassengers([passenger({ extraBags: 1 })], travel, null)["0.extraBags"]).toMatch(/does not sell/);
  });
});

describe("price estimate (FLT-21)", () => {
  it("charges seated passengers per leg, infants 10% (FLT-12b), bags per leg", () => {
    const estimate = estimateTotal(
      [{ price: 320 }, { price: 300 }],
      [{ type: "adult", extraBags: 1 }, { type: "child", extraBags: 0 }, { type: "infant", extraBags: 0 }],
      45,
    );
    expect(estimate).toMatchObject({ seated: 2, bags: 1, total: 640 + 32 + 45 + 600 + 30 + 45 });
    expect(estimate.perLeg[0].lines).toEqual([
      { type: "adult", count: 1, fare: 320, total: 320 },
      { type: "child", count: 1, fare: 320, total: 320 },
      { type: "infant", count: 1, fare: 32, total: 32 },
    ]);
  });
});

describe("formatting", () => {
  it("formats durations and overnight arrivals (GEN-06)", () => {
    expect(formatDuration(375)).toBe("6h 15m");
    expect(formatDuration(45)).toBe("45m");
    expect(dayOffset("2026-12-19T20:00:00Z", "Africa/Cairo", "2026-12-20T03:00:00Z", "Asia/Dubai")).toBe(1);
    expect(dayOffset("2026-12-19T08:30:00Z", "Africa/Cairo", "2026-12-19T14:45:00Z", "Europe/London")).toBe(0);
  });
});

describe("flightsApi", () => {
  it("sends every search parameter and the CSRF header on bookings", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ outbound: [], page: 1, pageSize: 10, outboundTotal: 0, seatsNeeded: 1 }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await flightsApi.search(criteria({ returnDate: "2026-12-26", minPrice: 100, adults: 2, infants: 1 }));
    const url = String(fetchMock.mock.calls[0][0]);
    for (const part of ["origin=CAI", "destination=LHR", "returnDate=2026-12-26", "minPrice=100", "adults=2", "infants=1", "sortBy=price"])
      expect(url).toContain(part);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ _id: "b1" }), { status: 201 }));
    await flightsApi.createBooking([{ flightId: "f1", cabinClass: "economy" }], [passenger({ passportNumber: " a1234567 " })]);
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(new Headers(init.headers).get("X-Triplify-CSRF")).toBe("1");
    expect(JSON.parse(String(init.body)).passengers[0]).toMatchObject({ passportNumber: "A1234567", extraBags: 0 });
  });

  it("loads every page of airports", async () => {
    const page = (n: number) => ({ items: [{ iataCode: n === 1 ? "LHR" : "CAI", name: "x", city: "x", country: "x", timeZone: "UTC" }], pageCount: 2 });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(page(1)), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(page(2)), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await flightsApi.airports()).map((a) => a.iataCode)).toEqual(["CAI", "LHR"]);
  });
});

describe("refund tiers (FLT-09, PAY-02)", () => {
  it("reads day tiers and the hour snapshot the same way, largest first", async () => {
    const { describeRefundTiers } = await import("./flights");
    const expected = [
      { label: "7 days or more before departure", refundPercentage: 100 },
      { label: "2 days or more before departure", refundPercentage: 50 },
      { label: "Less than 2 days before departure", refundPercentage: 0 },
    ];
    expect(
      describeRefundTiers([
        { daysBefore: 0, refundPercentage: 0 },
        { daysBefore: 7, refundPercentage: 100 },
        { daysBefore: 2, refundPercentage: 50 },
      ]),
    ).toEqual(expected);
    expect(
      describeRefundTiers([
        { hoursBeforeDeparture: 168, refundPercentage: 100 },
        { hoursBeforeDeparture: 48, refundPercentage: 50 },
        { hoursBeforeDeparture: 0, refundPercentage: 0 },
      ]),
    ).toEqual(expected);
    expect(describeRefundTiers([{ hoursBeforeDeparture: 0, refundPercentage: 10 }])[0].label).toBe("Any time before departure");
    expect(describeRefundTiers([{ hoursBeforeDeparture: 36, refundPercentage: 20 }])[0].label).toBe("36 hours or more before departure");
  });
});
