import { apiRequest } from "./api";

export interface HotelSearchQuery {
  checkInDate: string;
  checkOutDate: string;
  guests: number;
  city?: string;
  country?: string;
  rooms?: number;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: "price" | "rating";
  minRating?: number;
  page?: number;
}

export interface HotelCancellationTier {
  daysBefore: number;
  refundPercentage: number;
}

export interface HotelSearchRoomSuggestion {
  id: string;
  hotelId: string;
  name: string;
  number: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
}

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
  suggestedRooms: HotelSearchRoomSuggestion[];
  nightlyRoomsTotal: number;
  stayTotal: number;
  currency: string;
}

export interface HotelSearchResponse {
  items: HotelSearchResult[];
  total: number;
  page: number;
  pageCount: number;
}

/** Public hotel model returned by GET /hotels/:id. */
export interface HotelDetails {
  _id: string;
  name: string;
  description: string;
  city: string;
  country: string;
  address: string;
  starClass: number;
  amenities: string[];
  images: string[];
  active: boolean;
  verified: boolean;
  rating: number;
  reviewCount: number;
  timeZone: string;
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: HotelCancellationTier[];
  createdAt: string;
  updatedAt: string;
}

/** Room fields exposed by public room list/detail routes. */
export interface HotelRoom {
  _id: string;
  hotelId: string;
  name: string;
  number: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  active: boolean;
  availability: HotelDateRange[];
  blocked: HotelDateRange[];
  createdAt: string;
  updatedAt: string;
}

export interface HotelDateRange {
  from: string;
  to: string;
}

export interface HotelRoomListResponse {
  items: HotelRoom[];
  total: number;
  page: number;
  limit: number;
}

export interface AvailableRoomsQuery {
  checkInDate: string;
  checkOutDate: string;
  guests?: number;
}

export interface AvailableHotelRoom extends HotelSearchRoomSuggestion {
  canFitGuests?: boolean;
  stayTotal: number;
}

export interface AvailableRoomsResponse {
  hotelId: string;
  hotelName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  currency: string;
  rooms: AvailableHotelRoom[];
}

export interface HotelReview {
  id: string;
  bookingId: string;
  hotelId: string;
  author: { id: string; name: string };
  rating: number;
  text: string | null;
  moderatorReply: { text: string; updatedAt: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface HotelReviewsResponse {
  hotelId: string;
  averageRating: number | null;
  ratingCount: number;
  items: HotelReview[];
  total: number;
  page: number;
  pageCount: number;
}

function queryString(values: object) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params.toString();
}

export const hotelsApi = {
  search: (query: HotelSearchQuery, signal?: AbortSignal) =>
    apiRequest<HotelSearchResponse>(
      `/hotels/search?${queryString(query)}`,
      { signal },
    ),

  getDetails: (hotelId: string, signal?: AbortSignal) =>
    apiRequest<HotelDetails>(`/hotels/${hotelId}`, { signal }),

  getAvailableRooms: (
    hotelId: string,
    query: AvailableRoomsQuery,
    signal?: AbortSignal,
  ) =>
    apiRequest<AvailableRoomsResponse>(
      `/hotels/${hotelId}/available-rooms?${queryString(query)}`,
      { signal },
    ),

  listRooms: (hotelId: string, page = 1, signal?: AbortSignal) =>
    apiRequest<HotelRoomListResponse>(
      `/hotels/${hotelId}/rooms?${queryString({ page })}`,
      { signal },
    ),

  getRoom: (hotelId: string, roomId: string, signal?: AbortSignal) =>
    apiRequest<HotelRoom>(`/hotels/${hotelId}/rooms/${roomId}`, { signal }),

  listReviews: (hotelId: string, page = 1, signal?: AbortSignal) =>
    apiRequest<HotelReviewsResponse>(
      `/hotels/${hotelId}/reviews?${queryString({ page })}`,
      { signal },
    ),
};
