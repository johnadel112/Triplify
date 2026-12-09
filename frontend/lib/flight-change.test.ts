import { describe, expect, it } from "vitest";
import type { FlightBooking } from "./bookings";
import {
  canChangeBooking,
  candidateStatus,
  changeRequest,
  changeSearch,
  hasChange,
  passengerCounts,
  type ChangeCandidate,
} from "./flight-change";

const now = new Date("2027-05-01T00:00:00Z");
const passenger = (type: "adult" | "child" | "infant", extraBaggageKg = 0) => ({
  firstName: "A",
  lastName: "B",
  dateOfBirth: "1990-01-01",
  passportNumber: "P1",
  type,
  extraBaggageKg,
});
const leg = (flightId: string, from: string, to: string, dep: string, arr: string) => ({
  flightId,
  flightNumber: `DX${flightId}`,
  cabinClass: "economy",
  departureAirport: from,
  arrivalAirport: to,
  departureTime: dep,
  arrivalTime: arr,
  farePerSeat: 250,
  baggageCost: 0,
  legTotal: 500,
});
const booking = {
  _id: "b1",
  reference: "REF",
  status: "CONFIRMED",
  seatCount: 2,
  currency: "USD",
  totalPrice: 1000,
  firstDeparture: "2027-06-01T12:00:00Z",
  lastDeparture: "2027-06-08T12:00:00Z",
  cancellationPolicy: [],
  passengers: [passenger("adult"), passenger("child"), passenger("infant")],
  legs: [
    leg("1", "CAI", "FRA", "2027-06-01T12:00:00Z", "2027-06-01T16:00:00Z"),
    leg("2", "FRA", "CAI", "2027-06-08T12:00:00Z", "2027-06-08T16:00:00Z"),
  ],
} as unknown as FlightBooking;
const candidate = (over: Partial<ChangeCandidate> = {}): ChangeCandidate => ({
  _id: "9",
  flightNumber: "DX9",
  airlineId: "air",
  departureAirport: "CAI",
  arrivalAirport: "FRA",
  departureTimeUtc: "2027-06-02T09:00:00Z",
  arrivalTimeUtc: "2027-06-02T13:00:00Z",
  departureDate: "2027-06-02",
  status: "SCHEDULED",
  cabins: { economy: { seatCount: 10, price: 250 } },
  ...over,
});
const status = (c: ChangeCandidate, extra: object = {}) =>
  candidateStatus({ booking, legIndex: 0, candidate: c, airlineIds: ["air"], now, ...extra });

describe("flight change rules (FLT-27)", () => {
  it("only offers changes for upcoming confirmed bookings", () => {
    expect(canChangeBooking(booking, now)).toBe(true);
    expect(canChangeBooking({ ...booking, status: "CANCELLED" }, now)).toBe(false);
    expect(canChangeBooking({ ...booking, status: "PENDING" }, now)).toBe(false);
    expect(canChangeBooking(booking, new Date("2027-06-02T00:00:00Z"))).toBe(false);
  });

  it("searches the same route and cabin with the booking's passenger mix", () => {
    expect(passengerCounts(booking)).toEqual({ adults: 1, children: 1, infants: 1 });
    // Seeded bookings without passenger records still search for every seat.
    expect(passengerCounts({ passengers: [], seatCount: 3 })).toEqual({ adults: 3, children: 0, infants: 0 });
    expect(changeSearch(booking, 1, "2027-06-09")).toMatchObject({
      origin: "FRA",
      destination: "CAI",
      date: "2027-06-09",
      cabinClass: "economy",
      adults: 1,
      children: 1,
    });
  });

  it("accepts the same airline, route, cabin and leg total", () => {
    expect(status(candidate())).toEqual({ eligible: true, legTotal: 500 });
  });

  it("explains every rule the server enforces", () => {
    expect(status(candidate({ _id: "1" }))).toMatchObject({ reason: "Your current flight" });
    expect(status(candidate({ arrivalAirport: "LHR" }))).toMatchObject({ reason: "Different route" });
    expect(status(candidate({ airlineId: "other" }))).toMatchObject({ reason: "Different airline" });
    expect(status(candidate({ status: "CANCELLED" }))).toMatchObject({ reason: "Not available" });
    expect(status(candidate({ departureTimeUtc: "2027-04-01T00:00:00Z" }))).toMatchObject({ reason: "Already departed" });
    expect(status(candidate({ cabins: { business: { seatCount: 9, price: 250 } } }))).toMatchObject({ reason: "Cabin not offered" });
    expect(status(candidate({ cabins: { economy: { seatCount: 1, price: 250 } } }))).toMatchObject({ reason: "Not enough seats" });
    expect(status(candidate({ cabins: { economy: { seatCount: 9, price: 251 } } }))).toEqual({
      eligible: false,
      reason: "Different fare: a new booking is required",
      legTotal: 502,
    });
  });

  it("keeps a return leg after the outbound arrival", () => {
    const back = candidate({ _id: "8", departureAirport: "FRA", arrivalAirport: "CAI", departureTimeUtc: "2027-06-01T15:00:00Z" });
    expect(
      candidateStatus({ booking, legIndex: 1, candidate: back, now, previousArrival: booking.legs[0].arrivalTime }),
    ).toMatchObject({ reason: "Departs before the outbound flight arrives" });
  });

  it("reprices purchased kilograms at the replacement's per-kg rate", () => {
    const withBags = {
      ...booking,
      passengers: [passenger("adult", 10), passenger("child")],
      legs: [{ ...booking.legs[0], baggageCost: 120, legTotal: 620 }],
    } as unknown as FlightBooking;
    const check = (perKg: number) =>
      candidateStatus({ booking: withBags, legIndex: 0, candidate: candidate({ extraBaggagePricePerKg: perKg }), currentPerKg: 12, now });
    expect(check(12)).toEqual({ eligible: true, legTotal: 620 });
    expect(check(15)).toMatchObject({ eligible: false, legTotal: 650 });
  });

  it("sends every leg, replaced or kept, in booking order", () => {
    expect(hasChange(booking, {})).toBe(false);
    expect(hasChange(booking, { 1: "2" })).toBe(false);
    expect(hasChange(booking, { 1: "7" })).toBe(true);
    expect(changeRequest(booking, { 1: "7" })).toEqual({
      legs: [
        { flightId: "1", cabinClass: "economy" },
        { flightId: "7", cabinClass: "economy" },
      ],
    });
  });
});
