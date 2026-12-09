import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bookingsApi,
  computeFlightPriceBreakdown,
  estimateFlightCancellationQuote,
  formatHoldCountdown,
  isHoldExpired,
  NOTIFICATIONS_UPDATED_EVENT,
  notificationCategoryLabel,
  notificationHref,
  notificationsApi,
  paymentsApi,
  type AppNotification,
  type FlightBooking,
} from "./bookings";

const sampleFlight: FlightBooking = {
  _id: "507f1f77bcf86cd799439011",
  reference: "FLT12345",
  status: "CONFIRMED",
  legs: [
    {
      flightId: "507f1f77bcf86cd799439012",
      flightNumber: "TP101",
      cabinClass: "economy",
      departureAirport: "CAI",
      arrivalAirport: "LHR",
      departureTime: "2027-06-10T10:00:00.000Z",
      arrivalTime: "2027-06-10T15:00:00.000Z",
      farePerSeat: 200,
      baggageCost: 35,
      legTotal: 435,
    },
    {
      flightId: "507f1f77bcf86cd799439013",
      flightNumber: "TP102",
      cabinClass: "economy",
      departureAirport: "LHR",
      arrivalAirport: "CAI",
      departureTime: "2027-06-20T10:00:00.000Z",
      arrivalTime: "2027-06-20T15:00:00.000Z",
      farePerSeat: 220,
      baggageCost: 15,
      legTotal: 455,
    },
  ],
  passengers: [],
  seatCount: 2,
  currency: "USD",
  totalPrice: 890,
  firstDeparture: "2027-06-10T10:00:00.000Z",
  lastDeparture: "2027-06-20T10:00:00.000Z",
  cancellationPolicy: [
    { hoursBeforeDeparture: 72, refundPercentage: 100 },
    { hoursBeforeDeparture: 24, refundPercentage: 50 },
  ],
};

describe("booking price & cancellation helpers", () => {
  it("computes flight base fare, baggage fees, and grand total", () => {
    const breakdown = computeFlightPriceBreakdown(sampleFlight);
    expect(breakdown.baseFareTotal).toBe(840);
    expect(breakdown.baggageFeesTotal).toBe(50);
    expect(breakdown.platformFee).toBe(0);
    expect(breakdown.grandTotal).toBe(890);
    expect(breakdown.currency).toBe("USD");
  });

  it("uses the stored per-type fares, with infants at 10% (FLT-12b)", () => {
    const withInfant = {
      ...sampleFlight,
      passengers: [
        { ...sampleFlight.passengers[0], type: "adult" as const },
        { ...sampleFlight.passengers[0], type: "infant" as const },
      ],
      seatCount: 1,
      legs: [
        {
          ...sampleFlight.legs[0],
          farePerSeat: 300,
          baggageCost: 0,
          legTotal: 330,
          fareBreakdown: { adults: 1, children: 0, infants: 1, adultFare: 300, childFare: 300, infantFare: 30, fareTotal: 330 },
        },
      ],
      totalPrice: 330,
    };
    const breakdown = computeFlightPriceBreakdown(withInfant);
    expect(breakdown.legs[0].fareLines).toEqual([
      { type: "adult", count: 1, fare: 300, total: 300 },
      { type: "infant", count: 1, fare: 30, total: 30 },
    ]);
    expect(breakdown.baseFareTotal).toBe(330);
  });

  it("estimates flight cancellation tiers accurately", () => {
    const depMs = new Date(sampleFlight.firstDeparture).getTime();

    const fullRefund = estimateFlightCancellationQuote(
      sampleFlight,
      depMs - 72 * 3_600_000,
    );
    expect(fullRefund).toMatchObject({
      eligible: true,
      refundPercentage: 100,
      refundAmount: 890,
    });

    const partialRefund = estimateFlightCancellationQuote(
      sampleFlight,
      depMs - 30 * 3_600_000,
    );
    expect(partialRefund).toMatchObject({
      eligible: true,
      refundPercentage: 50,
      refundAmount: 445,
    });

    const zeroRefund = estimateFlightCancellationQuote(
      sampleFlight,
      depMs - 6 * 3_600_000,
    );
    expect(zeroRefund).toMatchObject({
      eligible: true,
      refundPercentage: 0,
      refundAmount: 0,
    });

    const departed = estimateFlightCancellationQuote(
      sampleFlight,
      depMs + 1000,
    );
    expect(departed).toMatchObject({
      eligible: false,
      reason: "FLIGHT_ALREADY_DEPARTED",
    });

    const pending = estimateFlightCancellationQuote({
      ...sampleFlight,
      status: "PENDING",
    });
    expect(pending).toMatchObject({
      eligible: false,
      reason: "BOOKING_NOT_CONFIRMED",
    });
  });

  it("evaluates hold expiration and countdown formatting", () => {
    const now = new Date("2027-01-01T12:00:00.000Z").getTime();
    const futureHold = new Date(now + 125_000).toISOString();
    const pastHold = new Date(now - 5_000).toISOString();

    expect(isHoldExpired(futureHold, "PENDING_PAYMENT", now)).toBe(false);
    expect(isHoldExpired(pastHold, "PENDING_PAYMENT", now)).toBe(true);
    expect(isHoldExpired(futureHold, "EXPIRED", now)).toBe(true);
    expect(isHoldExpired(pastHold, "CONFIRMED", now)).toBe(false);

    expect(formatHoldCountdown(futureHold, now)).toEqual({
      expired: false,
      remainingMs: 125_000,
      label: "02:05",
    });
    expect(formatHoldCountdown(pastHold, now)).toEqual({
      expired: true,
      remainingMs: 0,
      label: "00:00",
    });
  });

  it("maps notifications to deep links and category labels", () => {
    const base: AppNotification = {
      id: "n1",
      title: "Update",
      message: "Details",
      type: "BOOKING_CONFIRMED",
      read: false,
      createdAt: "2027-01-01T00:00:00.000Z",
    };

    expect(
      notificationHref({
        ...base,
        metadata: { bookingType: "FLIGHT", bookingId: "f1" },
      }),
    ).toEqual({ href: "/bookings/flight/f1", label: "View flight booking" });

    expect(
      notificationHref({
        ...base,
        metadata: { bookingType: "HOTEL", bookingId: "h1" },
      }),
    ).toEqual({ href: "/bookings/hotel/h1", label: "View hotel booking" });

    expect(
      notificationHref({ ...base, type: "ACCOUNT_STATUS_CHANGED" }),
    ).toEqual({ href: "/account", label: "View account" });

    expect(notificationCategoryLabel("REFUND_ISSUED")).toBe("Refund issued");
  });
});

describe("checkout, booking, and notification API clients", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", {});
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("sends policy acceptance, payment creation, and retry requests with CSRF", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ success: true, accepted: true }))
      .mockResolvedValueOnce(
        jsonResponse({ paymentId: "p1", clientSecret: "cs_test" }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ paymentId: "p1", clientSecret: "cs_test", retryCount: 1 }),
      );

    await paymentsApi.acceptPolicies("HOTEL", "b1");
    await paymentsApi.createPayment("HOTEL", "b1");
    await paymentsApi.retryPayment("p1");

    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/bookings/HOTEL/b1/accept-policies",
    );
    expect(fetchMock.mock.calls[0][1].body).toBe('{"accepted":true}');
    expect(fetchMock.mock.calls[0][1].headers.get("X-Triplify-CSRF")).toBe("1");

    expect(fetchMock.mock.calls[1][0]).toBe("/api/payments");
    expect(fetchMock.mock.calls[1][1].body).toBe(
      '{"bookingId":"b1","bookingType":"HOTEL"}',
    );

    expect(fetchMock.mock.calls[2][0]).toBe("/api/payments/p1/retry");
    expect(fetchMock.mock.calls[2][1].method).toBe("POST");
  });

  it("sends hotel cancellation confirmation payload", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "h1", status: "CANCELLED" }));
    await bookingsApi.cancelHotel("h1");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/hotel-bookings/h1/cancel");
    expect(fetchMock.mock.calls[0][1].body).toBe('{"confirmation":true}');
  });

  it("emits notification update event when marking read", async () => {
    const target = new EventTarget();
    const listener = vi.fn();
    target.addEventListener(NOTIFICATIONS_UPDATED_EVENT, listener);
    vi.stubGlobal("window", target);

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ success: true }))
      .mockResolvedValueOnce(jsonResponse({ success: true, modifiedCount: 2 }));

    await notificationsApi.markAsRead("n1");
    await notificationsApi.markAllAsRead();

    expect(fetchMock.mock.calls[0][0]).toBe("/api/notifications/n1/read");
    expect(fetchMock.mock.calls[0][1].method).toBe("PATCH");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/notifications/read-all");
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
