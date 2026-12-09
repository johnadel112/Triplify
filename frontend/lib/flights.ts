import { apiRequest, jsonBody } from "./api";
import type { FlightBooking } from "./bookings";

/** Cabin classes, in the backend's keys (FLT-04). */
export const CABIN_CLASSES = [
  "economy",
  "premiumEconomy",
  "business",
  "first",
] as const;
export type CabinClass = (typeof CABIN_CLASSES)[number];
export type PassengerType = "adult" | "child" | "infant";
export type SortBy = "price" | "duration" | "departureTime";

export interface Airport {
  iataCode: string;
  name: string;
  city: string;
  country: string;
  timeZone: string;
}

export interface CabinInfo {
  seatCount: number;
  price: number;
  freeBags?: number;
  maxBagWeightKg?: number;
}

/** One row of GET /api/flights/search. */
export interface FlightSummary {
  _id: string;
  flightNumber: string;
  airlineId?: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTimeUtc: string;
  arrivalTimeUtc: string;
  departureDate: string;
  status: string;
  cabins: Partial<Record<CabinClass, CabinInfo>>;
}

export interface FlightSearchResponse {
  outbound: FlightSummary[];
  return?: FlightSummary[];
  page: number;
  pageSize: number;
  outboundTotal: number;
  returnTotal?: number;
  seatsNeeded: number;
}

export interface AirlineCancellationTier {
  daysBefore: number;
  refundPercentage: number;
}

/** GET /api/flights/:id (FLT-17). */
export interface FlightDetails extends Omit<FlightSummary, "airlineId"> {
  airline?: {
    id: string;
    name: string;
    code?: string;
    logoUrl?: string;
    baggagePolicy?: { extraBagPrice: number; maxExtraBagsPerPassenger: number };
    cancellationTiers?: AirlineCancellationTier[];
  };
  departure: FlightEndpoint;
  arrival: FlightEndpoint;
  durationMinutes: number;
  cabinDetails: {
    cabinClass: CabinClass;
    price: number;
    seatsRemaining: number;
    freeBags: number | null;
    maxBagWeightKg: number | null;
  }[];
  cancellationTiers?: { hoursBeforeDeparture: number; refundPercentage: number }[];
}

export interface FlightEndpoint {
  airport: string;
  name?: string;
  city?: string;
  timeZone?: string;
  localTime?: string;
}

/** Everything the search form controls; also the URL query of /flights and /flights/book. */
export interface FlightSearchCriteria {
  origin: string;
  destination: string;
  date: string;
  returnDate?: string;
  cabinClass: CabinClass;
  adults: number;
  children: number;
  infants: number;
  minPrice?: number;
  maxPrice?: number;
  sortBy: SortBy;
  page: number;
}

export interface PassengerInput {
  type: PassengerType;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  passportNumber: string;
  extraBags: number;
}

export interface SeatMapEntry {
  seat: string;
  available: boolean;
  selected: boolean;
}

export interface BookingSeatMap {
  legIndex: number;
  cabinClass: string;
  seats: SeatMapEntry[];
}

export const DEFAULT_CRITERIA: FlightSearchCriteria = {
  origin: "",
  destination: "",
  date: "",
  cabinClass: "economy",
  adults: 1,
  children: 0,
  infants: 0,
  sortBy: "price",
  page: 1,
};

const IATA = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const toInt = (value: string | null, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
const toPrice = (value: string | null) => {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Reads search criteria from a URL query, ignoring anything malformed. */
export function parseCriteria(params: URLSearchParams): FlightSearchCriteria {
  const upper = (key: string) => (params.get(key) ?? "").trim().toUpperCase();
  const cabin = params.get("cabinClass") as CabinClass | null;
  const sort = params.get("sortBy") as SortBy | null;
  const origin = upper("origin");
  const destination = upper("destination");
  const date = params.get("date") ?? "";
  const returnDate = params.get("returnDate") ?? "";
  return {
    origin: IATA.test(origin) ? origin : "",
    destination: IATA.test(destination) ? destination : "",
    date: DATE.test(date) ? date : "",
    returnDate: DATE.test(returnDate) ? returnDate : undefined,
    cabinClass: cabin && CABIN_CLASSES.includes(cabin) ? cabin : "economy",
    adults: toInt(params.get("adults"), 1, 1, 9),
    children: toInt(params.get("children"), 0, 0, 8),
    infants: toInt(params.get("infants"), 0, 0, 9),
    minPrice: toPrice(params.get("minPrice")),
    maxPrice: toPrice(params.get("maxPrice")),
    sortBy: sort && ["price", "duration", "departureTime"].includes(sort) ? sort : "price",
    page: toInt(params.get("page"), 1, 1, 10000),
  };
}

/** Writes criteria back to a query string; default values are left out to keep URLs short. */
export function criteriaToQuery(criteria: Partial<FlightSearchCriteria>): string {
  const query = new URLSearchParams();
  const set = (key: string, value: unknown, skip?: unknown) => {
    if (value === undefined || value === "" || value === skip) return;
    query.set(key, String(value));
  };
  set("origin", criteria.origin);
  set("destination", criteria.destination);
  set("date", criteria.date);
  set("returnDate", criteria.returnDate);
  set("cabinClass", criteria.cabinClass, "economy");
  set("adults", criteria.adults, 1);
  set("children", criteria.children, 0);
  set("infants", criteria.infants, 0);
  set("minPrice", criteria.minPrice);
  set("maxPrice", criteria.maxPrice);
  set("sortBy", criteria.sortBy, "price");
  set("page", criteria.page, 1);
  return query.toString();
}

/** FLT-11/FLT-12/FLT-15: the same rules as the backend, checked before searching. */
export function validateCriteria(
  criteria: FlightSearchCriteria,
  today = new Date().toISOString().slice(0, 10),
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!criteria.origin) errors.origin = "Choose a departure airport.";
  if (!criteria.destination) errors.destination = "Choose an arrival airport.";
  if (criteria.origin && criteria.origin === criteria.destination)
    errors.destination = "Arrival must differ from departure.";
  if (!criteria.date) errors.date = "Choose a departure date.";
  else if (criteria.date < today) errors.date = "The departure date is in the past.";
  if (criteria.returnDate !== undefined) {
    if (!criteria.returnDate) errors.returnDate = "Choose a return date.";
    else if (criteria.date && criteria.returnDate < criteria.date)
      errors.returnDate = "Return must be on or after departure.";
  }
  const seated = criteria.adults + criteria.children;
  if (criteria.adults < 1) errors.passengers = "At least one adult is required.";
  else if (seated > 9) errors.passengers = "At most 9 seated passengers per booking.";
  else if (criteria.infants > criteria.adults)
    errors.passengers = "Each infant must travel with an adult.";
  if (
    criteria.minPrice !== undefined &&
    criteria.maxPrice !== undefined &&
    criteria.minPrice > criteria.maxPrice
  )
    errors.price = "Minimum price cannot be greater than maximum price.";
  return errors;
}

export function passengerList(criteria: Pick<FlightSearchCriteria, "adults" | "children" | "infants">): PassengerType[] {
  return [
    ...Array<PassengerType>(criteria.adults).fill("adult"),
    ...Array<PassengerType>(criteria.children).fill("child"),
    ...Array<PassengerType>(criteria.infants).fill("infant"),
  ];
}

export function emptyPassenger(type: PassengerType): PassengerInput {
  return { type, firstName: "", lastName: "", dateOfBirth: "", passportNumber: "", extraBags: 0 };
}

/** Age in whole years on a given day. */
export function ageOn(dateOfBirth: string, on: Date): number {
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    on.getUTCMonth() < dob.getUTCMonth() ||
    (on.getUTCMonth() === dob.getUTCMonth() && on.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** FLT-19: each passenger needs a name, date of birth matching their type, and a passport/ID. */
export function validatePassengers(
  passengers: PassengerInput[],
  travelDate: Date,
  maxExtraBags: number | null,
): Record<string, string> {
  const errors: Record<string, string> = {};
  passengers.forEach((p, i) => {
    const key = (field: string) => `${i}.${field}`;
    if (!p.firstName.trim()) errors[key("firstName")] = "First name is required.";
    if (!p.lastName.trim()) errors[key("lastName")] = "Last name is required.";
    if (!p.passportNumber.trim()) errors[key("passportNumber")] = "Passport or ID number is required.";
    else if (!/^[A-Za-z0-9]{5,20}$/.test(p.passportNumber.trim()))
      errors[key("passportNumber")] = "Use 5–20 letters or digits.";
    if (!DATE.test(p.dateOfBirth)) errors[key("dateOfBirth")] = "Date of birth is required.";
    else {
      const age = ageOn(p.dateOfBirth, travelDate);
      if (age < 0 || new Date(`${p.dateOfBirth}T00:00:00Z`) > new Date())
        errors[key("dateOfBirth")] = "Date of birth cannot be in the future.";
      else if (p.type === "adult" && age < 12)
        errors[key("dateOfBirth")] = "Adults are 12 or older on the travel date.";
      else if (p.type === "child" && (age < 2 || age > 11))
        errors[key("dateOfBirth")] = "Children are 2–11 years old on the travel date.";
      else if (p.type === "infant" && age > 1)
        errors[key("dateOfBirth")] = "Infants are under 2 on the travel date.";
    }
    if (p.extraBags > 0 && maxExtraBags === null)
      errors[key("extraBags")] = "This airline does not sell extra bags.";
    else if (maxExtraBags !== null && p.extraBags > maxExtraBags)
      errors[key("extraBags")] = `At most ${maxExtraBags} extra bags per passenger.`;
  });
  return errors;
}

/** FLT-12(b): infants (under 2, on a lap) pay this share of the cabin fare. */
export const INFANT_FARE_SHARE = 0.1;

export interface FareLine {
  type: PassengerType;
  count: number;
  /** Per passenger, per leg. */
  fare: number;
  total: number;
}

/** One leg's fares by passenger type; adults and children pay the seat price. */
export function fareLines(seatPrice: number, passengers: Pick<PassengerInput, "type">[]): FareLine[] {
  const round = (n: number) => Math.round(n * 100) / 100;
  return (["adult", "child", "infant"] as const)
    .map((type) => {
      const count = passengers.filter((p) => p.type === type).length;
      const fare = type === "infant" ? round(seatPrice * INFANT_FARE_SHARE) : seatPrice;
      return { type, count, fare, total: round(fare * count) };
    })
    .filter((line) => line.count > 0);
}

/**
 * The server's pricing (FLT-12(b), FLT-21), for an estimate before the booking is
 * created: adults and children pay the cabin fare on every leg, infants 10% of it,
 * and extra bags are charged per bag on every leg. The server's summary is the final word.
 */
export function estimateTotal(
  legs: { price: number }[],
  passengers: Pick<PassengerInput, "type" | "extraBags">[],
  extraBagPrice: number | null,
) {
  const seated = passengers.filter((p) => p.type !== "infant").length;
  const bags = passengers.reduce((sum, p) => sum + p.extraBags, 0);
  const round = (n: number) => Math.round(n * 100) / 100;
  const perLeg = legs.map((leg) => {
    const lines = fareLines(leg.price, passengers);
    return {
      lines,
      fare: round(lines.reduce((sum, l) => sum + l.total, 0)),
      baggage: round(bags * (extraBagPrice ?? 0)),
    };
  });
  return {
    seated,
    bags,
    perLeg,
    total: round(perLeg.reduce((sum, l) => sum + l.fare + l.baggage, 0)),
  };
}

/**
 * FLT-09: refund tiers as readable lines, largest threshold first. A tier applies from its
 * threshold up to the next larger one, so the 0 tier means "less than <smallest other> before".
 * Accepts day-based airline tiers or the hour-based snapshot stored on a booking.
 */
export type RefundTier = { refundPercentage: number } & ({ daysBefore: number } | { hoursBeforeDeparture: number });

export function describeRefundTiers(tiers: RefundTier[]): { label: string; refundPercentage: number }[] {
  const hours = tiers
    .map((t) => ({
      hours: "daysBefore" in t ? t.daysBefore * 24 : t.hoursBeforeDeparture,
      refundPercentage: t.refundPercentage,
    }))
    .sort((a, b) => b.hours - a.hours);
  const span = (h: number) =>
    h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"}` : `${h} hour${h === 1 ? "" : "s"}`;
  return hours.map((tier, i) => {
    if (tier.hours > 0) return { label: `${span(tier.hours)} or more before departure`, refundPercentage: tier.refundPercentage };
    const next = hours[i - 1];
    return {
      label: next ? `Less than ${span(hours[hours.length - 2]?.hours ?? next.hours)} before departure` : "Any time before departure",
      refundPercentage: tier.refundPercentage,
    };
  });
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function durationMinutes(flight: Pick<FlightSummary, "departureTimeUtc" | "arrivalTimeUtc">) {
  return Math.round(
    (Date.parse(flight.arrivalTimeUtc) - Date.parse(flight.departureTimeUtc)) / 60000,
  );
}

/** GEN-06: a time shown in the airport's own time zone, e.g. "Sat 19 Dec, 10:30". */
export function formatLocalTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    timeZone: timeZone || "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function cabinPrice(flight: Pick<FlightSummary, "cabins">, cabin: CabinClass) {
  return flight.cabins[cabin]?.price;
}

/** Days after departure the arrival happens, in local dates ("+1" for overnight flights). */
export function dayOffset(depIso: string, depZone: string, arrIso: string, arrZone: string) {
  const local = (iso: string, zone: string) =>
    new Date(iso).toLocaleDateString("en-CA", { timeZone: zone || "UTC" });
  const diff = (Date.parse(local(arrIso, arrZone)) - Date.parse(local(depIso, depZone))) / 86400000;
  return Math.round(diff);
}

export const flightsApi = {
  async airports(signal?: AbortSignal): Promise<Airport[]> {
    const all: Airport[] = [];
    for (let page = 1; page <= 50; page += 1) {
      const res = await apiRequest<{ items: Airport[]; pageCount: number }>(
        `/reference/airports?page=${page}`,
        { signal },
      );
      all.push(...res.items);
      if (page >= res.pageCount) break;
    }
    return all.sort((a, b) => a.iataCode.localeCompare(b.iataCode));
  },
  search(criteria: FlightSearchCriteria, signal?: AbortSignal) {
    const query = new URLSearchParams({
      origin: criteria.origin,
      destination: criteria.destination,
      date: criteria.date,
      cabinClass: criteria.cabinClass,
      adults: String(criteria.adults),
      children: String(criteria.children),
      infants: String(criteria.infants),
      sortBy: criteria.sortBy,
      page: String(criteria.page),
    });
    if (criteria.returnDate) query.set("returnDate", criteria.returnDate);
    if (criteria.minPrice !== undefined) query.set("minPrice", String(criteria.minPrice));
    if (criteria.maxPrice !== undefined) query.set("maxPrice", String(criteria.maxPrice));
    return apiRequest<FlightSearchResponse>(`/flights/search?${query}`, { signal });
  },
  details(id: string, signal?: AbortSignal) {
    return apiRequest<FlightDetails>(`/flights/${encodeURIComponent(id)}`, { signal });
  },
  /** FLT-19/FLT-21: passengers and bags; returns the server-priced summary (no seats taken yet). */
  createBooking(
    legs: { flightId: string; cabinClass: CabinClass }[],
    passengers: PassengerInput[],
  ) {
    return apiRequest<FlightBooking>("/flight-bookings", {
      method: "POST",
      ...jsonBody({
        legs,
        passengers: passengers.map((p) => ({
          type: p.type,
          firstName: p.firstName.trim(),
          lastName: p.lastName.trim(),
          dateOfBirth: p.dateOfBirth,
          passportNumber: p.passportNumber.trim().toUpperCase(),
          extraBags: p.extraBags,
        })),
      }),
    });
  },
  /** FLT-22: reserves the seats for 10 minutes. */
  hold(bookingId: string) {
    return apiRequest<FlightBooking>("/flight-bookings/hold", {
      method: "POST",
      ...jsonBody({ bookingId }),
    });
  },
  seatMap(bookingId: string, legIndex: number, signal?: AbortSignal) {
    return apiRequest<BookingSeatMap>(
      `/flight-bookings/${encodeURIComponent(bookingId)}/seat-map/${legIndex}`,
      { signal },
    );
  },
  selectSeats(bookingId: string, legIndex: number, seats: string[]) {
    return apiRequest<{ legIndex: number; seats: string[] }>(
      `/flight-bookings/${encodeURIComponent(bookingId)}/seats`,
      { method: "PUT", ...jsonBody({ legIndex, seats }) },
    );
  },
};
