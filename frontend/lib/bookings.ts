import { apiBlob, apiRequest, jsonBody } from "./api";
import type { Page } from "./admin";

export type BookingType = "FLIGHT" | "HOTEL";

export type PaymentStatus =
  | "PENDING"
  | "SUCCEEDED"
  | "FAILED"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";

export type RefundStatus =
  | "NOT_APPLICABLE"
  | "PENDING"
  | "SUCCEEDED"
  | "FAILED";

export type FlightBookingStatus =
  | "DRAFT"
  | "PENDING"
  | "CONFIRMED"
  | "CANCELLED"
  | "EXPIRED";

export type HotelBookingStatus =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED";

export type BookingTab = "upcoming" | "past" | "cancelled";

export type NotificationType =
  | "BOOKING_CONFIRMED"
  | "BOOKING_CANCELLED"
  | "REFUND_ISSUED"
  | "FLIGHT_SCHEDULE_CHANGED"
  | "ACCOUNT_STATUS_CHANGED"
  | "PROVIDER_STATUS_CHANGED"
  | "REPORT_RESOLVED"
  | "GENERAL";

export interface FlightBookingLeg {
  flightId: string;
  flightNumber: string;
  cabinClass: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  farePerSeat: number;
  baggageCost: number;
  legTotal: number;
  selectedSeats?: string[];
  /** FLT-12(b): fares by passenger type; absent on bookings made before infant fares. */
  fareBreakdown?: {
    adults: number;
    children: number;
    infants: number;
    adultFare: number;
    childFare: number;
    infantFare: number;
    fareTotal: number;
  };
}

export interface FlightPassenger {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  passportNumber: string;
  type: "adult" | "child" | "infant";
  extraBaggageKg?: number;
  extraBags?: number;
}

export interface FlightCancellationTier {
  hoursBeforeDeparture: number;
  refundPercentage: number;
}

export interface FlightBooking {
  _id: string;
  id?: string;
  reference: string;
  status: FlightBookingStatus;
  legs: FlightBookingLeg[];
  passengers: FlightPassenger[];
  seatCount: number;
  currency: string;
  totalPrice: number;
  firstDeparture: string;
  lastDeparture: string;
  cancellationPolicy: FlightCancellationTier[];
  holdExpiresAt?: string;
  paymentId?: string;
  confirmedAt?: string;
  cancelledAt?: string;
  refundAmount?: number;
  baggagePolicy?: {
    extraBagPrice?: number;
    maxExtraBagsPerPassenger?: number;
    legs: {
      flightId: string;
      cabinClass: string;
      freeBags?: number;
      maxBagWeightKg?: number;
    }[];
  };
  cancelledBy?: "USER" | "PROVIDER";
  refundStatus?: RefundStatus;
  refundId?: string;
  createdAt?: string;
}

export interface FlightBookingsListResponse {
  items: FlightBooking[];
  total: number;
  page: number;
  limit: number;
}

export interface FlightETicket {
  reference: string;
  passengers: {
    name: string;
    type: string;
    extraBaggageKg: number;
    extraBags: number;
  }[];
  legs: {
    flightNumber: string;
    cabinClass: string;
    selectedSeats: string[];
    from: string;
    to: string;
    departureUtc: string;
    arrivalUtc: string;
    departureLocal: string;
    arrivalLocal: string;
  }[];
  totalPaid: number;
  currency: string;
  issuedAt?: string;
}

export interface FlightCancelResponse {
  reference: string;
  status: "CANCELLED";
  refundAmount: number;
  refundStatus?: RefundStatus;
  currency: string;
}

export interface HotelCancellationTier {
  daysBefore: number;
  refundPercentage: number;
}

export interface HotelBookedRoom {
  roomId: string;
  name: string;
  type: string;
  beds: number;
  adults: number;
  children: number;
  childrenAges: number[];
  pricePerNight: string;
  subtotal: string;
}

export interface HotelBooking {
  id: string;
  reference: string | null;
  status: HotelBookingStatus;
  hotel: { id: string; name: string };
  checkInDate: string;
  checkOutDate: string;
  checkInAt: string;
  checkOutAt: string;
  timeZone: string;
  nights: number;
  rooms: HotelBookedRoom[];
  guests: { adults: number; children: number };
  total: { amount: string; currency: string };
  policy: {
    checkInTime: string;
    checkOutTime: string;
    cancellationTiers: HotelCancellationTier[];
  };
  holdExpiresAt?: string;
  canCancel: boolean;
  paymentId?: string;
  confirmedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  expiredAt?: string;
  cancellation?: {
    daysBefore: number;
    refundPercentage: number;
    refundAmount: string;
    refundStatus: RefundStatus;
    refundId?: string;
  };
  /** HTL-23: the traveler's own review of a completed stay, if any. */
  review?: import("./hotels").HotelReview | null;
  createdAt: string;
}

export interface CreateHotelBookingInput {
  hotelId: string;
  checkInDate: string;
  checkOutDate: string;
  rooms: {
    roomId: string;
    adults: number;
    childrenAges?: number[];
  }[];
}

export interface HotelBookingsListResponse extends Page<HotelBooking> {
  group: "UPCOMING" | "PAST" | "CANCELLED";
  counts: {
    UPCOMING: number;
    PAST: number;
    CANCELLED: number;
  };
}

export interface HotelCancellationQuote {
  bookingId: string;
  reference: string | null;
  checkInDate: string;
  eligible: boolean;
  reason?: "BOOKING_NOT_CONFIRMED" | "CHECK_IN_DATE_REACHED";
  daysBefore?: number;
  refundPercentage?: number;
  refundAmount?: string;
  total: string;
  currency: string;
  cancellationTiers: HotelCancellationTier[];
}

export interface HotelPoliciesPayload {
  checkInTime: string;
  checkOutTime: string;
  cancellationPolicy: {
    tiers: HotelCancellationTier[];
  };
}

export interface FlightPoliciesPayload {
  cancellationPolicy: {
    tiers: FlightCancellationTier[];
  };
  baggagePolicy: {
    extraBagPrice: number | null;
    maxExtraBagsPerPassenger: number | null;
    currency: string;
    legs: {
      flightId: string;
      flightNumber: string;
      cabinClass: string;
      freeBags: number | null;
      maxBagWeightKg: number | null;
      extraBaggagePricePerKg: number;
      currency: string;
    }[];
  };
}

export type BookingPoliciesResponse =
  | {
      bookingId: string;
      bookingType: "HOTEL";
      policies: HotelPoliciesPayload;
    }
  | {
      bookingId: string;
      bookingType: "FLIGHT";
      policies: FlightPoliciesPayload;
    };

export interface AcceptPoliciesResponse {
  success: boolean;
  bookingId: string;
  bookingType: BookingType;
  accepted: boolean;
  acceptedAt: string;
}

export interface PaymentIntentResponse {
  paymentId: string;
  clientSecret: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  policyAcceptedAt?: string;
  retryCount?: number;
}

export interface PaymentDetails {
  id: string;
  bookingId: string;
  bookingType: BookingType;
  amount: number;
  currency: string;
  status: PaymentStatus;
  transactionId: string;
  retryCount: number;
  policyAccepted: boolean;
  policyAcceptedAt?: string;
  createdAt: string;
}

export interface RefundDetails {
  id: string;
  paymentId: string;
  bookingId: string;
  bookingType: BookingType;
  amount: number;
  currency: string;
  stripeRefundId?: string;
  reason: "USER_CANCELLATION" | "PROVIDER_CANCELLATION";
  refundPercentage: number;
  status: "PENDING" | "SUCCEEDED" | "FAILED";
  createdAt: string;
}

export type ProcessRefundResponse =
  | {
      refundId: string;
      amount: number;
      currency: string;
      refundPercentage: number;
      status: "PENDING" | "SUCCEEDED" | "FAILED";
      stripeRefundId?: string;
      createdAt: string;
    }
  | {
      message: string;
      refundAmount: number;
      refundPercentage: number;
      status: "NO_REFUND";
    };

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  readAt?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface UnreadCountResponse {
  count: number;
}

export const NOTIFICATIONS_UPDATED_EVENT = "triplify:notifications-updated";

export function emitNotificationsUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
  }
}

export function getFlightBookingId(booking: FlightBooking): string {
  return booking.id ?? booking._id;
}

export function normalizeBookingTab(tab?: string | null): BookingTab {
  if (tab === "past" || tab === "cancelled" || tab === "upcoming") return tab;
  return "upcoming";
}

export function hotelGroupForTab(
  tab: BookingTab,
): "UPCOMING" | "PAST" | "CANCELLED" {
  switch (tab) {
    case "past":
      return "PAST";
    case "cancelled":
      return "CANCELLED";
    default:
      return "UPCOMING";
  }
}

/** PAY-04: the single platform currency, matching the backend's PLATFORM_CURRENCY. */
export const PLATFORM_CURRENCY = "EGP";

export function formatMoney(
  amount: number | string | undefined | null,
  currency = PLATFORM_CURRENCY,
): string {
  const num = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (num === undefined || num === null || !Number.isFinite(num)) {
    return `— ${currency}`;
  }
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return currency === "USD" ? `$${formatted} USD` : `${formatted} ${currency}`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatCabinLabel(cabin: string): string {
  switch (cabin) {
    case "premiumEconomy":
      return "Premium Economy";
    case "economy":
      return "Economy";
    case "business":
      return "Business";
    case "first":
      return "First";
    default:
      return cabin;
  }
}

export interface PassengerFareLine {
  type: "adult" | "child" | "infant";
  count: number;
  /** Per passenger on this leg. */
  fare: number;
  total: number;
}

/**
 * FLT-12(b): one leg's fares by passenger type, as the server priced them. Older
 * bookings without a stored breakdown charged seated passengers only.
 */
export function legFareLines(booking: FlightBooking, leg: FlightBookingLeg): PassengerFareLine[] {
  const round = (n: number) => Math.round(n * 100) / 100;
  const count = (type: PassengerFareLine["type"]) => booking.passengers.filter((p) => p.type === type).length;
  const b = leg.fareBreakdown;
  const rows: [PassengerFareLine["type"], number, number][] = b
    ? [
        ["adult", b.adults, b.adultFare],
        ["child", b.children, b.childFare],
        ["infant", b.infants, b.infantFare],
      ]
    : [
        // Seeded or older bookings may list fewer passengers than seats.
        ["adult", Math.max(count("adult"), booking.seatCount - count("child")), leg.farePerSeat],
        ["child", count("child"), leg.farePerSeat],
        ["infant", count("infant"), 0],
      ];
  return rows
    .filter(([, n]) => n > 0)
    .map(([type, n, fare]) => ({ type, count: n, fare, total: round(n * fare) }));
}

export function computeFlightPriceBreakdown(booking: FlightBooking) {
  const legs = booking.legs.map((leg) => {
    const fareLines = legFareLines(booking, leg);
    const baseFare = Math.round(fareLines.reduce((sum, l) => sum + l.total, 0) * 100) / 100;
    const baggageFee = Math.round((leg.baggageCost ?? 0) * 100) / 100;
    return {
      flightNumber: leg.flightNumber,
      route: `${leg.departureAirport} → ${leg.arrivalAirport}`,
      cabinClass: leg.cabinClass,
      farePerSeat: leg.farePerSeat,
      seatCount: booking.seatCount,
      fareLines,
      baseFare,
      baggageFee,
      legTotal: leg.legTotal,
    };
  });
  const baseFareTotal =
    Math.round(legs.reduce((sum, leg) => sum + leg.baseFare, 0) * 100) / 100;
  const baggageFeesTotal =
    Math.round(legs.reduce((sum, leg) => sum + leg.baggageFee, 0) * 100) / 100;
  return {
    legs,
    baseFareTotal,
    baggageFeesTotal,
    platformFee: 0,
    grandTotal: booking.totalPrice,
    currency: booking.currency || PLATFORM_CURRENCY,
  };
}

export interface FlightCancellationQuoteEstimate {
  eligible: boolean;
  reason?: "BOOKING_NOT_CONFIRMED" | "FLIGHT_ALREADY_DEPARTED";
  hoursBefore?: number;
  refundPercentage?: number;
  refundAmount?: number;
  total: number;
  currency: string;
}

/**
 * Mirrors backend FlightBookingsService.cancel / refundPercentFor rules so
 * travelers see an accurate estimate before confirming cancellation.
 */
export function estimateFlightCancellationQuote(
  booking: FlightBooking,
  nowMs = Date.now(),
): FlightCancellationQuoteEstimate {
  const total = booking.totalPrice;
  const currency = booking.currency || PLATFORM_CURRENCY;
  if (booking.status !== "CONFIRMED") {
    return { eligible: false, reason: "BOOKING_NOT_CONFIRMED", total, currency };
  }
  const departureMs = new Date(booking.firstDeparture).getTime();
  const hoursBefore = (departureMs - nowMs) / 3_600_000;
  if (!Number.isFinite(hoursBefore) || hoursBefore <= 0) {
    return {
      eligible: false,
      reason: "FLIGHT_ALREADY_DEPARTED",
      total,
      currency,
    };
  }
  const tiers = [...(booking.cancellationPolicy ?? [])].sort(
    (a, b) => b.hoursBeforeDeparture - a.hoursBeforeDeparture,
  );
  const refundPercentage =
    tiers.find((tier) => hoursBefore >= tier.hoursBeforeDeparture)
      ?.refundPercentage ?? 0;
  const refundAmount =
    Math.round(((total * refundPercentage) / 100) * 100) / 100;
  return {
    eligible: true,
    hoursBefore,
    refundPercentage,
    refundAmount,
    total,
    currency,
  };
}

export function isHoldExpired(
  holdExpiresAt?: string,
  status?: string,
  nowMs = Date.now(),
): boolean {
  if (status === "EXPIRED") return true;
  if (status !== "PENDING" && status !== "PENDING_PAYMENT") return false;
  if (!holdExpiresAt) return false;
  const expiresMs = new Date(holdExpiresAt).getTime();
  return Number.isFinite(expiresMs) && expiresMs <= nowMs;
}

export function formatHoldCountdown(
  holdExpiresAt?: string,
  nowMs = Date.now(),
): { expired: boolean; remainingMs: number; label: string } {
  if (!holdExpiresAt) {
    return { expired: false, remainingMs: 0, label: "—" };
  }
  const expiresMs = new Date(holdExpiresAt).getTime();
  if (!Number.isFinite(expiresMs)) {
    return { expired: false, remainingMs: 0, label: "—" };
  }
  const remainingMs = Math.max(0, expiresMs - nowMs);
  if (remainingMs <= 0) {
    return { expired: true, remainingMs: 0, label: "00:00" };
  }
  const totalSeconds = Math.floor(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return {
    expired: false,
    remainingMs,
    label: `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`,
  };
}

export function notificationCategoryLabel(type: NotificationType): string {
  switch (type) {
    case "BOOKING_CONFIRMED":
      return "Booking confirmed";
    case "BOOKING_CANCELLED":
      return "Booking cancelled";
    case "REFUND_ISSUED":
      return "Refund issued";
    case "FLIGHT_SCHEDULE_CHANGED":
      return "Schedule change";
    case "ACCOUNT_STATUS_CHANGED":
      return "Account update";
    case "PROVIDER_STATUS_CHANGED":
      return "Provider update";
    case "REPORT_RESOLVED":
      return "Moderation";
    default:
      return "Update";
  }
}

export function notificationHref(
  notification: AppNotification,
): { href: string; label: string } | null {
  const meta = notification.metadata ?? {};
  const bookingId =
    typeof meta.bookingId === "string" ? meta.bookingId : undefined;
  const bookingType =
    typeof meta.bookingType === "string"
      ? meta.bookingType.toUpperCase()
      : undefined;

  if (bookingId && bookingType === "FLIGHT") {
    return {
      href: `/bookings/flight/${bookingId}`,
      label: "View flight booking",
    };
  }
  if (bookingId && bookingType === "HOTEL") {
    return {
      href: `/bookings/hotel/${bookingId}`,
      label: "View hotel booking",
    };
  }
  if (
    notification.type === "BOOKING_CONFIRMED" ||
    notification.type === "BOOKING_CANCELLED" ||
    notification.type === "REFUND_ISSUED" ||
    notification.type === "FLIGHT_SCHEDULE_CHANGED"
  ) {
    return { href: "/bookings", label: "Open My Bookings" };
  }
  if (notification.type === "ACCOUNT_STATUS_CHANGED") {
    return { href: "/account", label: "View account" };
  }
  return null;
}

export const bookingsApi = {
  listFlights: (tab: BookingTab = "upcoming", page = 1, limit = 10, signal?: AbortSignal) =>
    apiRequest<FlightBookingsListResponse>(
      `/flight-bookings?tab=${tab}&page=${page}&limit=${limit}`,
      { signal },
    ),

  getFlight: (id: string, signal?: AbortSignal) =>
    apiRequest<FlightBooking>(`/flight-bookings/${id}`, { signal }),

  getFlightETicket: (id: string, signal?: AbortSignal) =>
    apiRequest<FlightETicket>(`/flight-bookings/${id}/e-ticket`, { signal }),

  /** FLT-23: the e-ticket as a PDF; owner only, confirmed bookings only. */
  getFlightETicketPdf: (id: string) => apiBlob(`/flight-bookings/${encodeURIComponent(id)}/e-ticket.pdf`),

  cancelFlight: (id: string) =>
    apiRequest<FlightCancelResponse>(`/flight-bookings/${id}/cancel`, {
      method: "POST",
    }),

  listHotels: (
    group: "UPCOMING" | "PAST" | "CANCELLED" = "UPCOMING",
    page = 1,
    signal?: AbortSignal,
  ) =>
    apiRequest<HotelBookingsListResponse>(
      `/hotel-bookings?group=${group}&page=${page}`,
      { signal },
    ),

  createHotelBooking: (input: CreateHotelBookingInput) =>
    apiRequest<HotelBooking>("/hotel-bookings", {
      method: "POST",
      ...jsonBody(input),
    }),

  getHotel: (id: string, signal?: AbortSignal) =>
    apiRequest<HotelBooking>(`/hotel-bookings/${id}`, { signal }),

  confirmHotel: (id: string) =>
    apiRequest<HotelBooking>(`/hotel-bookings/${id}/confirm`, {
      method: "POST",
    }),

  getHotelCancellationQuote: (id: string, signal?: AbortSignal) =>
    apiRequest<HotelCancellationQuote>(
      `/hotel-bookings/${id}/cancellation-quote`,
      { signal },
    ),

  cancelHotel: (id: string) =>
    apiRequest<HotelBooking>(`/hotel-bookings/${id}/cancel`, {
      method: "POST",
      ...jsonBody({ confirmation: true }),
    }),
};

export const paymentsApi = {
  getPolicies: (bookingType: BookingType, bookingId: string, signal?: AbortSignal) =>
    apiRequest<BookingPoliciesResponse>(
      `/bookings/${bookingType}/${bookingId}/policies`,
      { signal },
    ),

  acceptPolicies: (bookingType: BookingType, bookingId: string) =>
    apiRequest<AcceptPoliciesResponse>(
      `/bookings/${bookingType}/${bookingId}/accept-policies`,
      {
        method: "POST",
        ...jsonBody({ accepted: true }),
      },
    ),

  createPayment: (bookingType: BookingType, bookingId: string) =>
    apiRequest<PaymentIntentResponse>("/payments", {
      method: "POST",
      ...jsonBody({ bookingId, bookingType }),
    }),

  retryPayment: (paymentId: string) =>
    apiRequest<PaymentIntentResponse>(`/payments/${paymentId}/retry`, {
      method: "POST",
    }),

  getPayment: (paymentId: string, signal?: AbortSignal) =>
    apiRequest<PaymentDetails>(`/payments/${paymentId}`, { signal }),

  getRefund: (refundId: string, signal?: AbortSignal) =>
    apiRequest<RefundDetails>(`/refunds/${refundId}`, { signal }),

  processRefund: (input: {
    bookingId: string;
    bookingType: BookingType;
    reason: "USER_CANCELLATION" | "PROVIDER_CANCELLATION";
    daysBefore?: number;
  }) =>
    apiRequest<ProcessRefundResponse>("/refunds", {
      method: "POST",
      ...jsonBody(input),
    }),
};

export const notificationsApi = {
  list: (page = 1, limit = 10, signal?: AbortSignal) =>
    apiRequest<Page<AppNotification>>(
      `/notifications?page=${page}&limit=${limit}`,
      { signal },
    ),

  unreadCount: (signal?: AbortSignal) =>
    apiRequest<UnreadCountResponse>("/notifications/unread-count", { signal }),

  markAsRead: async (id: string) => {
    const res = await apiRequest<{ success: boolean }>(
      `/notifications/${id}/read`,
      { method: "PATCH" },
    );
    emitNotificationsUpdated();
    return res;
  },

  markAllAsRead: async () => {
    const res = await apiRequest<{ success: boolean; modifiedCount: number }>(
      "/notifications/read-all",
      { method: "PATCH" },
    );
    emitNotificationsUpdated();
    return res;
  },
};
