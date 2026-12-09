/**
 * FLT-27: change an upcoming confirmed flight booking. The backend allows a
 * replacement only on the same airline, route and cabin, at exactly the same
 * leg total (fare plus baggage), keeping the number of legs. These helpers
 * mirror those rules so the UI can explain them before the request; the
 * server stays the authority and its errors are shown as returned.
 */
import { fareLines } from "./flights";
import { apiRequest, jsonBody } from "./api";
import type { FlightBooking, FlightBookingLeg } from "./bookings";
import type { CabinClass, FlightSearchCriteria, FlightSummary } from "./flights";

export type ChangeCandidate = FlightSummary & { extraBaggagePricePerKg?: number };

export type CandidateStatus =
  | { eligible: true; legTotal: number }
  | { eligible: false; reason: string; legTotal?: number };

const cents = (value: number) => Math.round(value * 100);

/** Only upcoming confirmed bookings can be changed. */
export function canChangeBooking(
  booking: Pick<FlightBooking, "status" | "firstDeparture">,
  now = new Date(),
) {
  return booking.status === "CONFIRMED" && new Date(booking.firstDeparture) > now;
}

/** Passenger mix for a search that returns flights with enough seats for this booking. */
export function passengerCounts(booking: Pick<FlightBooking, "passengers" | "seatCount">) {
  const count = (type: string) => booking.passengers.filter((p) => p.type === type).length;
  const children = count("child");
  const infants = count("infant");
  const adults = Math.max(count("adult"), booking.seatCount - children, 1);
  return { adults, children, infants: Math.min(infants, adults) };
}

/** The search that lists replacements for one leg on a chosen date. */
export function changeSearch(
  booking: Pick<FlightBooking, "legs" | "passengers" | "seatCount">,
  legIndex: number,
  date: string,
): FlightSearchCriteria {
  const leg = booking.legs[legIndex];
  return {
    origin: leg.departureAirport,
    destination: leg.arrivalAirport,
    date,
    cabinClass: leg.cabinClass as CabinClass,
    ...passengerCounts(booking),
    sortBy: "departureTime",
    page: 1,
  };
}

/** Total extra baggage weight bought for the booking, in kilograms. */
export function purchasedBaggageKg(booking: Pick<FlightBooking, "passengers">) {
  return booking.passengers.reduce((sum, p) => sum + (p.extraBaggageKg ?? 0), 0);
}

/**
 * What this leg would cost on `candidate`: the same seats in the same cabin,
 * with purchased extra kilograms repriced at the candidate's per-kg rate when
 * both rates are known (extra-bag prices are the airline's and do not change).
 */
export function replacementLegTotal(
  booking: Pick<FlightBooking, "passengers" | "seatCount">,
  leg: FlightBookingLeg,
  candidate: ChangeCandidate,
  currentPerKg?: number,
) {
  const cabin = candidate.cabins[leg.cabinClass as CabinClass];
  if (!cabin) return undefined;
  const kg = purchasedBaggageKg(booking);
  const perKgDelta =
    kg && candidate.extraBaggagePricePerKg !== undefined && currentPerKg !== undefined
      ? kg * (candidate.extraBaggagePricePerKg - currentPerKg)
      : 0;
  // FLT-12(b): infants pay 10% of the fare; bookings without a stored
  // breakdown predate that rule and are compared with infants at zero, as the server does.
  const fares = leg.fareBreakdown
    ? fareLines(cabin.price, booking.passengers).reduce((sum, l) => sum + l.total, 0)
    : cabin.price * booking.seatCount;
  return (cents(fares) + cents(leg.baggageCost + perKgDelta)) / 100;
}

/** Whether `candidate` can replace leg `legIndex`, and if not, why. */
export function candidateStatus(input: {
  booking: Pick<FlightBooking, "legs" | "passengers" | "seatCount">;
  legIndex: number;
  candidate: ChangeCandidate;
  /** The booked airline's id(s); when given, other airlines are not eligible. */
  airlineIds?: string[];
  /** The booked flight's per-kg extra baggage price, when known. */
  currentPerKg?: number;
  /** For a return leg: arrival time of the outbound flight being kept or chosen. */
  previousArrival?: string;
  now?: Date;
}): CandidateStatus {
  const { booking, legIndex, candidate } = input;
  const leg = booking.legs[legIndex];
  if (candidate._id === leg.flightId) return { eligible: false, reason: "Your current flight" };
  if (
    candidate.departureAirport !== leg.departureAirport ||
    candidate.arrivalAirport !== leg.arrivalAirport
  )
    return { eligible: false, reason: "Different route" };
  if (
    input.airlineIds?.length &&
    candidate.airlineId &&
    !input.airlineIds.includes(candidate.airlineId)
  )
    return { eligible: false, reason: "Different airline" };
  if (candidate.status && candidate.status !== "SCHEDULED")
    return { eligible: false, reason: "Not available" };
  if (new Date(candidate.departureTimeUtc) <= (input.now ?? new Date()))
    return { eligible: false, reason: "Already departed" };
  const cabin = candidate.cabins[leg.cabinClass as CabinClass];
  if (!cabin) return { eligible: false, reason: "Cabin not offered" };
  if (cabin.seatCount < booking.seatCount)
    return { eligible: false, reason: "Not enough seats" };
  if (input.previousArrival && new Date(candidate.departureTimeUtc) <= new Date(input.previousArrival))
    return { eligible: false, reason: "Departs before the outbound flight arrives" };
  const legTotal = replacementLegTotal(booking, leg, candidate, input.currentPerKg)!;
  if (cents(legTotal) !== cents(leg.legTotal))
    return {
      eligible: false,
      reason: "Different fare: a new booking is required",
      legTotal,
    };
  return { eligible: true, legTotal };
}

/** The PATCH body: every leg, replaced or kept, in booking order. */
export function changeRequest(
  booking: Pick<FlightBooking, "legs">,
  replacements: Record<number, string | undefined>,
) {
  return {
    legs: booking.legs.map((leg, index) => ({
      flightId: replacements[index] ?? leg.flightId,
      cabinClass: leg.cabinClass,
    })),
  };
}

/** True when at least one leg is replaced by a different flight. */
export function hasChange(
  booking: Pick<FlightBooking, "legs">,
  replacements: Record<number, string | undefined>,
) {
  return booking.legs.some((leg, i) => replacements[i] && replacements[i] !== leg.flightId);
}

export const flightChangeApi = {
  change: (bookingId: string, body: ReturnType<typeof changeRequest>) =>
    apiRequest<FlightBooking>(`/flight-bookings/${encodeURIComponent(bookingId)}/change`, {
      method: "PATCH",
      ...jsonBody(body),
    }),
};
