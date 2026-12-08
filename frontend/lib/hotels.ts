import { apiRequest, jsonBody } from "./api";
import type { HotelBooking } from "./bookings";

export type HotelSort = "price" | "rating";

export interface City {
  code: string;
  name: string;
  country: string;
  timeZone: string;
}

export interface Country {
  code: string;
  name: string;
  currency?: string;
}

export interface PublicRoom {
  id: string;
  hotelId: string;
  name: string;
  number: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
}

/** One row of GET /api/hotels/search (HTL-11/HTL-12). */
export interface HotelSearchResult {
  id: string;
  name: string;
  description: string;
  city: string;
  country: string;
  address: string;
  images: string[];
  amenities: string[];
  starClass: number;
  averageRating: number | null;
  ratingCount: number;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  guestCount: number;
  roomCount: number;
  cheapestQualifyingRoomPricePerNight: number;
  suggestedRooms: PublicRoom[];
  nightlyRoomsTotal: number;
  stayTotal: number;
  currency: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}

/** GET /api/hotels/:id (HTL-02). */
export interface HotelDetails {
  _id: string;
  id?: string;
  name: string;
  description: string;
  city: string;
  country: string;
  address: string;
  starClass: number;
  images: string[];
  amenities: string[];
  timeZone: string;
  checkInTime?: string;
  checkOutTime?: string;
  cancellationTiers: { daysBefore: number; refundPercentage: number }[];
}

export interface AvailableRoom extends PublicRoom {
  canFitGuests?: boolean;
  stayTotal: number;
}

export interface AvailableRooms {
  hotelId: string;
  hotelName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  currency: string;
  rooms: AvailableRoom[];
}

export interface HotelReview {
  id: string;
  bookingId: string;
  hotelId: string;
  author: { id: string; name: string };
  rating: number;
  text: string | null;
  moderatorReply: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HotelReviews extends Page<HotelReview> {
  hotelId: string;
  averageRating: number | null;
  ratingCount: number;
}

/** The hotel search form and the URL query of /hotels and /hotels/[id]. */
export interface HotelCriteria {
  city: string;
  country: string;
  checkInDate: string;
  checkOutDate: string;
  guests: number;
  rooms: number;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sortBy: HotelSort;
  page: number;
}

/** How a traveler fills one chosen room (HTL-16). */
export interface RoomChoice {
  roomId: string;
  adults: number;
  childrenAges: number[];
}

export const DEFAULT_HOTEL_CRITERIA: HotelCriteria = {
  city: "",
  country: "",
  checkInDate: "",
  checkOutDate: "",
  guests: 2,
  rooms: 1,
  sortBy: "price",
  page: 1,
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const int = (v: string | null, fallback: number, min: number, max: number) => {
  const n = Number(v);
  return v !== null && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
const optionalNumber = (v: string | null, min: number, max = Number.MAX_SAFE_INTEGER) => {
  if (v === null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};

export function parseHotelCriteria(params: URLSearchParams): HotelCriteria {
  const checkIn = params.get("checkInDate") ?? "";
  const checkOut = params.get("checkOutDate") ?? "";
  const sort = params.get("sortBy");
  return {
    city: (params.get("city") ?? "").trim().slice(0, 100),
    country: (params.get("country") ?? "").trim().toUpperCase().slice(0, 100),
    checkInDate: DATE.test(checkIn) ? checkIn : "",
    checkOutDate: DATE.test(checkOut) ? checkOut : "",
    guests: int(params.get("guests"), 2, 1, 100),
    rooms: int(params.get("rooms"), 1, 1, 10),
    minPrice: optionalNumber(params.get("minPrice"), 0),
    maxPrice: optionalNumber(params.get("maxPrice"), 0.01),
    minRating: optionalNumber(params.get("minRating"), 1, 5),
    sortBy: sort === "rating" ? "rating" : "price",
    page: int(params.get("page"), 1, 1, 100000),
  };
}

export function hotelCriteriaToQuery(c: Partial<HotelCriteria>): string {
  const q = new URLSearchParams();
  const set = (key: string, value: unknown, skip?: unknown) => {
    if (value === undefined || value === "" || value === skip) return;
    q.set(key, String(value));
  };
  set("city", c.city);
  set("country", c.country);
  set("checkInDate", c.checkInDate);
  set("checkOutDate", c.checkOutDate);
  set("guests", c.guests);
  set("rooms", c.rooms, 1);
  set("minPrice", c.minPrice);
  set("maxPrice", c.maxPrice);
  set("minRating", c.minRating);
  set("sortBy", c.sortBy, "price");
  set("page", c.page, 1);
  return q.toString();
}

export function nightsBetween(checkIn: string, checkOut: string) {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86400000);
}

/** HTL-11: the same rules as the backend, checked before searching. */
export function validateHotelCriteria(c: HotelCriteria, today = new Date().toISOString().slice(0, 10)) {
  const errors: Record<string, string> = {};
  if (!c.city && !c.country) errors.destination = "Choose a city or a country.";
  if (!c.checkInDate) errors.checkInDate = "Choose a check-in date.";
  else if (c.checkInDate < today) errors.checkInDate = "Check-in cannot be in the past.";
  if (!c.checkOutDate) errors.checkOutDate = "Choose a check-out date.";
  else if (c.checkInDate && c.checkOutDate <= c.checkInDate) errors.checkOutDate = "Check-out must be after check-in.";
  else if (c.checkInDate && nightsBetween(c.checkInDate, c.checkOutDate) > 30)
    errors.checkOutDate = "Stays can be at most 30 nights.";
  if (c.guests < c.rooms) errors.guests = "Each room needs at least one guest.";
  if (c.minPrice !== undefined && c.maxPrice !== undefined && c.minPrice > c.maxPrice)
    errors.price = "Minimum price cannot be greater than maximum price.";
  return errors;
}

/** HTL-16: every chosen room has an adult, fits its guests, and children are 0–17. */
export function validateRoomChoices(choices: RoomChoice[], rooms: Map<string, PublicRoom>) {
  const errors: Record<string, string> = {};
  if (!choices.length) errors.rooms = "Choose at least one room.";
  if (choices.length > 10) errors.rooms = "At most 10 rooms per reservation.";
  for (const choice of choices) {
    const room = rooms.get(choice.roomId);
    if (!room) {
      errors[choice.roomId] = "This room is no longer available.";
      continue;
    }
    if (choice.adults < 1) errors[choice.roomId] = "Each room needs at least one adult.";
    else if (choice.childrenAges.some((a) => !Number.isInteger(a) || a < 0 || a > 17))
      errors[choice.roomId] = "Children's ages must be 0–17.";
    else if (choice.adults + choice.childrenAges.length > room.maxOccupancy)
      errors[choice.roomId] = `${room.name} sleeps at most ${room.maxOccupancy}.`;
  }
  return errors;
}

export function stayEstimate(choices: RoomChoice[], rooms: Map<string, PublicRoom>, nights: number) {
  const nightly = choices.reduce((sum, c) => sum + Math.round((rooms.get(c.roomId)?.pricePerNight ?? 0) * 100), 0);
  return { nightly: nightly / 100, total: (nightly * nights) / 100 };
}

export function hotelId(hotel: { id?: string; _id?: string }) {
  return String(hotel.id ?? hotel._id);
}

async function allPages<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const res = await apiRequest<{ items: T[]; pageCount: number }>(`${path}?page=${page}`, { signal });
    all.push(...res.items);
    if (page >= res.pageCount) break;
  }
  return all;
}

export const hotelsApi = {
  cities: (signal?: AbortSignal) => allPages<City>("/reference/cities", signal),
  countries: (signal?: AbortSignal) => allPages<Country>("/reference/countries", signal),
  search(c: HotelCriteria, signal?: AbortSignal) {
    const q = new URLSearchParams({
      checkInDate: c.checkInDate,
      checkOutDate: c.checkOutDate,
      guests: String(c.guests),
      rooms: String(c.rooms),
      sortBy: c.sortBy,
      page: String(c.page),
    });
    if (c.city) q.set("city", c.city);
    if (c.country) q.set("country", c.country);
    if (c.minPrice !== undefined) q.set("minPrice", String(c.minPrice));
    if (c.maxPrice !== undefined) q.set("maxPrice", String(c.maxPrice));
    if (c.minRating !== undefined) q.set("minRating", String(c.minRating));
    return apiRequest<Page<HotelSearchResult>>(`/hotels/search?${q}`, { signal });
  },
  details: (id: string, signal?: AbortSignal) => apiRequest<HotelDetails>(`/hotels/${encodeURIComponent(id)}`, { signal }),
  availableRooms(id: string, checkInDate: string, checkOutDate: string, signal?: AbortSignal) {
    const q = new URLSearchParams({ checkInDate, checkOutDate });
    return apiRequest<AvailableRooms>(`/hotels/${encodeURIComponent(id)}/available-rooms?${q}`, { signal });
  },
  reviews: (id: string, page = 1, signal?: AbortSignal) =>
    apiRequest<HotelReviews>(`/hotels/${encodeURIComponent(id)}/reviews?page=${page}`, { signal }),
  /** HTL-16/HTL-18: holds every chosen room together for 10 minutes. */
  reserve(hotel: string, checkInDate: string, checkOutDate: string, rooms: RoomChoice[]) {
    return apiRequest<HotelBooking>("/hotel-bookings", {
      method: "POST",
      ...jsonBody({ hotelId: hotel, checkInDate, checkOutDate, rooms }),
    });
  },
  submitReview: (bookingId: string, rating: number, text?: string) =>
    apiRequest<HotelReview>(`/hotel-bookings/${encodeURIComponent(bookingId)}/review`, {
      method: "POST",
      ...jsonBody(text?.trim() ? { rating, text: text.trim() } : { rating }),
    }),
  updateReview: (reviewId: string, rating: number, text?: string) =>
    apiRequest<HotelReview>(`/reviews/${encodeURIComponent(reviewId)}`, {
      method: "PATCH",
      ...jsonBody({ rating, text: text?.trim() ?? "" }),
    }),
  deleteReview: (reviewId: string) =>
    apiRequest<unknown>(`/reviews/${encodeURIComponent(reviewId)}`, { method: "DELETE" }),
};
