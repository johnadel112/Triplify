import { describe, expect, it } from "vitest";
import type { FlightBooking, HotelBooking } from "./bookings";
import {
  attachableBookings,
  optionValue,
  parseOptionValue,
  pdfFileName,
  type BookingAttachment,
} from "./itinerary-bookings";

const flight = (id: string, status: string, departure: string) =>
  ({
    _id: id,
    id,
    reference: `REF-${id}`,
    status,
    firstDeparture: departure,
    legs: [{ flightNumber: "DX101", departureAirport: "CAI", arrivalAirport: "ATH", departureTime: departure }],
  }) as unknown as FlightBooking;

const hotel = (id: string, status: string, checkIn: string) =>
  ({
    id,
    reference: `H-${id}`,
    status,
    hotel: { id: "h", name: "Demo Nile Hotel" },
    checkInDate: checkIn,
    checkOutDate: "2027-01-09",
  }) as unknown as HotelBooking;

describe("itinerary booking helpers", () => {
  it("offers confirmed, not yet attached bookings, soonest first", () => {
    const attached = [{ type: "FLIGHT", bookingId: "f2" } as BookingAttachment];
    const options = attachableBookings(
      [flight("f1", "CONFIRMED", "2027-02-01T10:00:00Z"), flight("f2", "CONFIRMED", "2027-01-01T10:00:00Z"), flight("f3", "CANCELLED", "2027-01-01T10:00:00Z")],
      [hotel("h1", "CONFIRMED", "2027-01-05"), hotel("h2", "PENDING_PAYMENT", "2027-01-05")],
      attached,
    );
    expect(options.map(optionValue)).toEqual(["HOTEL:h1", "FLIGHT:f1"]);
    expect(options[1].label).toBe("REF-f1 · DX101 CAI–ATH");
    expect(options[0].label).toContain("Demo Nile Hotel");
  });

  it("removes duplicates when a booking appears in two lists", () => {
    const f = flight("f1", "CONFIRMED", "2027-02-01T10:00:00Z");
    expect(attachableBookings([f, f], [], [])).toHaveLength(1);
  });

  it("round-trips select values and names the PDF", () => {
    expect(parseOptionValue("HOTEL:abc")).toEqual({ type: "HOTEL", bookingId: "abc" });
    expect(parseOptionValue("TRAIN:abc")).toBeNull();
    expect(parseOptionValue("")).toBeNull();
    expect(pdfFileName("123")).toBe("itinerary-123.pdf");
  });
});
