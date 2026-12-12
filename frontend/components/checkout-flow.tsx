"use client";

import { FareLines } from "@/components/flights/fare-lines";
import { AirportTime } from "@/components/flights/airport-time";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import {
  bookingsApi,
  computeFlightPriceBreakdown,
  formatCabinLabel,
  formatDateTime,
  formatMoney,
  isHoldExpired,
  paymentsApi,
  type BookingPoliciesResponse,
  type BookingType,
  type FlightBooking,
  type HotelBooking,
  type PaymentDetails,
  type PaymentIntentResponse,
  PLATFORM_CURRENCY,
} from "@/lib/bookings";
import { ApiError } from "@/lib/api";
import { HoldCountdown, StatusBadge } from "./booking-status-badge";
import { Breadcrumbs, Checkbox, Notice, Skeleton } from "./ui";

const STRIPE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";

let cachedStripeKey = "";
let cachedStripePromise: Promise<Stripe | null> | null = null;

function getStripePromise() {
  if (!STRIPE_PUBLISHABLE_KEY) return null;
  if (!cachedStripePromise || cachedStripeKey !== STRIPE_PUBLISHABLE_KEY) {
    cachedStripeKey = STRIPE_PUBLISHABLE_KEY;
    cachedStripePromise = loadStripe(STRIPE_PUBLISHABLE_KEY);
  }
  return cachedStripePromise;
}

function StripePaymentForm({
  amountLabel,
  returnUrl,
  disabled,
  onSubmitted,
  onStripeError,
}: {
  amountLabel: string;
  returnUrl: string;
  disabled: boolean;
  onSubmitted(): void;
  onStripeError(message: string): void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements || submitting || disabled || loadFailed) return;
    setSubmitting(true);
    onStripeError("");
    const result = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
      confirmParams: { return_url: returnUrl },
    });
    if (result.error) {
      onStripeError(
        result.error.message ??
          "Your card could not be processed. You can retry before the hold expires.",
      );
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    onSubmitted();
  }

  return (
    <form className="checkout-stripe-form" onSubmit={handleSubmit}>
      <PaymentElement
        onLoadError={({ error }) => {
          // E.g. an invalid or revoked publishable key: say so instead of
          // leaving an empty form with a Pay button that can never succeed.
          setLoadFailed(true);
          onStripeError(
            `The payment form could not load${error.message ? `: ${error.message.replace(/\.?$/, ".")}` : "."} No money was taken.`,
          );
        }}
      />
      <div className="actions">
        <button
          type="submit"
          className="button"
          disabled={!stripe || !elements || submitting || disabled || loadFailed}
        >
          {submitting ? "Processing payment…" : `Pay ${amountLabel}`}
        </button>
      </div>
    </form>
  );
}

export function CheckoutFlow({
  bookingType,
  bookingId,
  initialPaymentId,
  redirectStatus,
}: {
  bookingType: BookingType;
  bookingId: string;
  initialPaymentId?: string;
  redirectStatus?: string;
}) {
  const [flight, setFlight] = useState<FlightBooking | null>(null);
  const [hotel, setHotel] = useState<HotelBooking | null>(null);
  const [policies, setPolicies] = useState<BookingPoliciesResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");

  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [policyAcceptedAt, setPolicyAcceptedAt] = useState<string | null>(null);

  const [intent, setIntent] = useState<PaymentIntentResponse | null>(null);
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetails | null>(
    null,
  );
  const [busyAction, setBusyAction] = useState<
    "none" | "create" | "retry" | "poll" | "confirm"
  >("none");
  const [actionError, setActionError] = useState("");
  const [stripeError, setStripeError] = useState("");
  const [awaitingWebhook, setAwaitingWebhook] = useState(
    redirectStatus === "succeeded" || redirectStatus === "processing",
  );
  const [holdExpiredLocal, setHoldExpiredLocal] = useState(false);
  const pollAttempts = useRef(0);

  const loadBookingAndPolicies = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [bookingRes, policiesRes] = await Promise.all([
          bookingType === "FLIGHT"
            ? bookingsApi.getFlight(bookingId, signal)
            : bookingsApi.getHotel(bookingId, signal),
          paymentsApi.getPolicies(bookingType, bookingId, signal),
        ]);
        if (signal?.aborted) return;

        if (bookingType === "FLIGHT") {
          const f = bookingRes as FlightBooking;
          setFlight(f);
          setHotel(null);
          if (f.paymentId) {
            try {
              const p = await paymentsApi.getPayment(f.paymentId, signal);
              if (!signal?.aborted) {
                setPaymentDetails(p);
                if (p.policyAcceptedAt) setPolicyAcceptedAt(p.policyAcceptedAt);
              }
            } catch {
              // Payment details are optional when checking out.
            }
          }
        } else {
          const h = bookingRes as HotelBooking;
          setHotel(h);
          setFlight(null);
          if (h.paymentId) {
            try {
              const p = await paymentsApi.getPayment(h.paymentId, signal);
              if (!signal?.aborted) {
                setPaymentDetails(p);
                if (p.policyAcceptedAt) setPolicyAcceptedAt(p.policyAcceptedAt);
              }
            } catch {
              // Payment details are optional when checking out.
            }
          }
        }
        setPolicies(policiesRes);
        setLoadError("");
      } catch (cause) {
        if (!signal?.aborted) {
          setLoadError(
            cause instanceof ApiError
              ? cause.message
              : "Unable to load checkout details.",
          );
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [bookingId, bookingType],
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      bookingType === "FLIGHT"
        ? bookingsApi.getFlight(bookingId, controller.signal)
        : bookingsApi.getHotel(bookingId, controller.signal),
      paymentsApi.getPolicies(bookingType, bookingId, controller.signal),
    ])
      .then(async ([bookingRes, policiesRes]) => {
        if (controller.signal.aborted) return;
        if (bookingType === "FLIGHT") {
          const f = bookingRes as FlightBooking;
          setFlight(f);
          setHotel(null);
          if (f.paymentId) {
            try {
              const p = await paymentsApi.getPayment(
                f.paymentId,
                controller.signal,
              );
              if (!controller.signal.aborted) {
                setPaymentDetails(p);
                if (p.policyAcceptedAt) setPolicyAcceptedAt(p.policyAcceptedAt);
              }
            } catch {
              // Payment details are optional when checking out.
            }
          }
        } else {
          const h = bookingRes as HotelBooking;
          setHotel(h);
          setFlight(null);
          if (h.paymentId) {
            try {
              const p = await paymentsApi.getPayment(
                h.paymentId,
                controller.signal,
              );
              if (!controller.signal.aborted) {
                setPaymentDetails(p);
                if (p.policyAcceptedAt) setPolicyAcceptedAt(p.policyAcceptedAt);
              }
            } catch {
              // Payment details are optional when checking out.
            }
          }
        }
        setPolicies(policiesRes);
        setLoadError("");
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setLoadError(
            cause instanceof ApiError
              ? cause.message
              : "Unable to load checkout details.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [bookingId, bookingType, revision]);

  useEffect(() => {
    if (!initialPaymentId) return;
    const controller = new AbortController();
    paymentsApi
      .getPayment(initialPaymentId, controller.signal)
      .then((details) => {
        if (!controller.signal.aborted) {
          setPaymentDetails(details);
          if (details.policyAcceptedAt) {
            setPolicyAccepted(true);
            setPolicyAcceptedAt(details.policyAcceptedAt);
          }
        }
      })
      .catch(() => {
        // Ignore invalid redirect payment ID.
      });
    return () => controller.abort();
  }, [initialPaymentId]);

  const activeBookingStatus =
    bookingType === "FLIGHT" ? flight?.status : hotel?.status;
  const activeHoldExpiresAt =
    bookingType === "FLIGHT" ? flight?.holdExpiresAt : hotel?.holdExpiresAt;
  const bookingReference =
    bookingType === "FLIGHT" ? flight?.reference : hotel?.reference;
  const expired =
    holdExpiredLocal ||
    isHoldExpired(activeHoldExpiresAt, activeBookingStatus);

  const isConfirmed = activeBookingStatus === "CONFIRMED";
  const isAlreadyCancelled = activeBookingStatus === "CANCELLED";
  const isCompleted = activeBookingStatus === "COMPLETED";
  const isDraftFlight =
    bookingType === "FLIGHT" && activeBookingStatus === "DRAFT";

  const activePaymentId = intent?.paymentId ?? paymentDetails?.id;
  const activePaymentStatus =
    paymentDetails?.status ?? intent?.status ?? null;

  const hotelStatus = hotel?.status;

  const refreshPaymentAndBooking = useCallback(async () => {
    if (!activePaymentId) {
      await loadBookingAndPolicies();
      return;
    }
    setBusyAction("poll");
    setActionError("");
    try {
      const latestPayment = await paymentsApi.getPayment(activePaymentId);
      setPaymentDetails(latestPayment);

      if (latestPayment.status === "FAILED") {
        setAwaitingWebhook(false);
      }

      if (latestPayment.status === "SUCCEEDED") {
        setAwaitingWebhook(false);
        if (bookingType === "HOTEL" && hotelStatus === "PENDING_PAYMENT") {
          setBusyAction("confirm");
          try {
            const confirmedHotel = await bookingsApi.confirmHotel(bookingId);
            setHotel(confirmedHotel);
          } catch (confirmErr) {
            setActionError(
              confirmErr instanceof ApiError
                ? confirmErr.message
                : "Payment succeeded, but confirmation is still reconciling.",
            );
            await loadBookingAndPolicies();
          }
        } else {
          await loadBookingAndPolicies();
        }
      } else {
        await loadBookingAndPolicies();
      }
    } catch (cause) {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to refresh payment status.",
      );
    } finally {
      setBusyAction("none");
    }
  }, [activePaymentId, bookingId, bookingType, hotelStatus, loadBookingAndPolicies]);

  useEffect(() => {
    if (!awaitingWebhook || !activePaymentId) return;
    if (
      activePaymentStatus === "SUCCEEDED" &&
      (isConfirmed || expired || isAlreadyCancelled)
    ) {
      return;
    }
    if (activePaymentStatus === "FAILED") return;

    const timer = window.setInterval(() => {
      pollAttempts.current += 1;
      if (pollAttempts.current > 15) {
        window.clearInterval(timer);
        setAwaitingWebhook(false);
        return;
      }
      void refreshPaymentAndBooking();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [
    activePaymentId,
    activePaymentStatus,
    awaitingWebhook,
    expired,
    isAlreadyCancelled,
    isConfirmed,
    refreshPaymentAndBooking,
  ]);

  async function handleAcceptAndCreatePayment() {
    if (busyAction !== "none" || !policyAccepted || expired) return;
    setBusyAction("create");
    setActionError("");
    setStripeError("");
    try {
      const accepted = await paymentsApi.acceptPolicies(bookingType, bookingId);
      setPolicyAcceptedAt(accepted.acceptedAt);
      const created = await paymentsApi.createPayment(bookingType, bookingId);
      setIntent(created);
      const details = await paymentsApi.getPayment(created.paymentId);
      setPaymentDetails(details);
    } catch (cause) {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to initialize Stripe payment.",
      );
    } finally {
      setBusyAction("none");
    }
  }

  async function handleRetryPayment() {
    if (!activePaymentId || busyAction !== "none" || expired) return;
    setBusyAction("retry");
    setActionError("");
    setStripeError("");
    try {
      const retried = await paymentsApi.retryPayment(activePaymentId);
      setIntent(retried);
      const details = await paymentsApi.getPayment(retried.paymentId);
      setPaymentDetails(details);
      setAwaitingWebhook(false);
      pollAttempts.current = 0;
    } catch (cause) {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to retry payment right now.",
      );
    } finally {
      setBusyAction("none");
    }
  }

  const stripePromise = useMemo(() => getStripePromise(), []);

  if (loading) {
    return (
      <div className="container page-space">
        <Skeleton />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="container page-space">
        <Breadcrumbs
          items={[
            { label: "Triplify", href: "/" },
            { label: "My bookings", href: "/bookings" },
            { label: "Checkout" },
          ]}
        />
        <h1>Checkout unavailable</h1>
        <Notice error>{loadError}</Notice>
        <div className="actions">
          <button
            type="button"
            className="button"
            onClick={() => {
              setLoading(true);
              setRevision((v) => v + 1);
            }}
          >
            Try again
          </button>
          <Link href="/bookings" className="text-link">
            Back to My bookings
          </Link>
        </div>
      </div>
    );
  }

  const detailHref =
    bookingType === "FLIGHT"
      ? `/bookings/flight/${bookingId}`
      : `/bookings/hotel/${bookingId}`;

  const totalAmountLabel =
    bookingType === "FLIGHT"
      ? formatMoney(flight?.totalPrice, flight?.currency)
      : formatMoney(hotel?.total.amount, hotel?.total.currency);

  const flightBreakdown = flight ? computeFlightPriceBreakdown(flight) : null;

  const returnUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/checkout?type=${bookingType}&bookingId=${bookingId}${activePaymentId ? `&paymentId=${activePaymentId}` : ""}`
      : "";

  const showSuccessState =
    isConfirmed ||
    (activePaymentStatus === "SUCCEEDED" &&
      !expired &&
      !isAlreadyCancelled);

  const showFailedState =
    !expired &&
    !showSuccessState &&
    (activePaymentStatus === "FAILED" || Boolean(stripeError));

  const showPendingState =
    !expired &&
    !showSuccessState &&
    activePaymentStatus === "PENDING";

  return (
    <div className="container page-space">
      <Breadcrumbs
        items={[
          { label: "Triplify", href: "/" },
          { label: "My bookings", href: "/bookings" },
          { label: "Checkout" },
        ]}
      />

      <div className="checkout-header">
        <div>
          <span className="section-kicker">
            {bookingType === "FLIGHT" ? "FLIGHT CHECKOUT" : "HOTEL CHECKOUT"}
          </span>
          <h1>
            {bookingType === "FLIGHT"
              ? "Review and pay for your flight"
              : `Complete your stay at ${hotel?.hotel.name ?? "Hotel"}`}
          </h1>
          <p className="lede">
            Review your itinerary, final {PLATFORM_CURRENCY} total, fees, and provider policies
            before authorizing your Stripe test-mode payment.
          </p>
        </div>
        <div className="checkout-status-cluster">
          <StatusBadge status={activeBookingStatus} />
          {activePaymentStatus && <StatusBadge status={activePaymentStatus} />}
        </div>
      </div>

      {!isConfirmed && !isAlreadyCancelled && !isCompleted && activeHoldExpiresAt && (
        <HoldCountdown
          holdExpiresAt={activeHoldExpiresAt}
          onExpire={() => setHoldExpiredLocal(true)}
        />
      )}

      <div className="checkout-grid">
        <div className="checkout-main">
          {/* Booking summary */}
          <section className="card-panel" aria-labelledby="summary-heading">
            <h2 id="summary-heading">
              {bookingType === "FLIGHT"
                ? "Flight itinerary & passengers"
                : "Hotel stay & room details"}
            </h2>

            {bookingType === "FLIGHT" && flight && (
              <>
                <p className="muted-copy">
                  Booking reference: <code>{flight.reference}</code> &bull;{" "}
                  {flight.seatCount} seat(s) reserved
                </p>
                <div className="stack-list">
                  {flight.legs.map((leg, idx) => (
                    <div key={`${leg.flightId}-${idx}`} className="subcard">
                      <div className="subcard-row">
                        <strong>
                          {leg.flightNumber}: {leg.departureAirport} &rarr;{" "}
                          {leg.arrivalAirport}
                        </strong>
                        <span className="badge">
                          {formatCabinLabel(leg.cabinClass)}
                        </span>
                      </div>
                      <p className="muted-copy">
                        Departs <AirportTime iso={leg.departureTime} airport={leg.departureAirport} /> &bull;
                        Arrives <AirportTime iso={leg.arrivalTime} airport={leg.arrivalAirport} />
                      </p>
                    </div>
                  ))}
                </div>
                {flight.passengers.length > 0 && (
                  <div className="subcard" style={{ marginTop: "14px" }}>
                    <strong>Passengers ({flight.passengers.length})</strong>
                    <ul className="plain-list">
                      {flight.passengers.map((p, i) => (
                        <li key={`${p.passportNumber}-${i}`}>
                          {p.firstName} {p.lastName} ({p.type})
                          {(p.extraBags ?? 0) > 0 &&
                            ` • ${p.extraBags} extra bag(s)`}
                          {(p.extraBaggageKg ?? 0) > 0 &&
                            ` • ${p.extraBaggageKg} kg extra weight`}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            {bookingType === "HOTEL" && hotel && (
              <>
                <p className="muted-copy">
                  {hotel.reference ? (
                    <>
                      Reference: <code>{hotel.reference}</code> &bull;{" "}
                    </>
                  ) : (
                    <>Reference issued upon payment confirmation &bull; </>
                  )}
                  Check-in: <strong>{hotel.checkInDate}</strong> &bull;
                  Check-out: <strong>{hotel.checkOutDate}</strong> ({hotel.nights}{" "}
                  night{hotel.nights === 1 ? "" : "s"})
                </p>
                <div className="stack-list">
                  {hotel.rooms.map((room) => (
                    <div key={room.roomId} className="subcard">
                      <div className="subcard-row">
                        <strong>
                          {room.name} ({room.type})
                        </strong>
                        <strong>
                          {formatMoney(room.subtotal, hotel.total.currency)}
                        </strong>
                      </div>
                      <p className="muted-copy">
                        {room.beds} bed(s) &bull; {room.adults} adult(s),{" "}
                        {room.children} child(ren) &bull;{" "}
                        {formatMoney(room.pricePerNight, hotel.total.currency)}{" "}
                        / night &times; {hotel.nights} night(s)
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Provider Policies (PAY-02) */}
          <section className="card-panel" aria-labelledby="policies-heading">
            <h2 id="policies-heading">Provider policies &amp; terms</h2>
            {policies?.bookingType === "FLIGHT" && (
              <div className="stack-list">
                <div className="subcard">
                  <strong>Airline cancellation policy</strong>
                  {policies.policies.cancellationPolicy.tiers.length === 0 ? (
                    <p className="muted-copy">
                      No refundable cancellation tiers configured for this fare
                      (0% refund on user cancellation).
                    </p>
                  ) : (
                    <ul className="plain-list">
                      {policies.policies.cancellationPolicy.tiers.map(
                        (tier, idx) => (
                          <li key={idx}>
                            Cancel at least{" "}
                            <strong>{tier.hoursBeforeDeparture} hours</strong>{" "}
                            before departure:{" "}
                            <strong>{tier.refundPercentage}% refund</strong>
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                </div>
                <div className="subcard">
                  <strong>Baggage allowance &amp; extra fees</strong>
                  <p className="muted-copy">
                    Extra bag fee:{" "}
                    {policies.policies.baggagePolicy.extraBagPrice !== null
                      ? formatMoney(
                          policies.policies.baggagePolicy.extraBagPrice,
                          policies.policies.baggagePolicy.currency,
                        )
                      : "Not offered"}
                    {policies.policies.baggagePolicy.maxExtraBagsPerPassenger !==
                    null
                      ? ` • Max ${policies.policies.baggagePolicy.maxExtraBagsPerPassenger} extra bag(s) per passenger`
                      : ""}
                  </p>
                  <ul className="plain-list">
                    {policies.policies.baggagePolicy.legs.map((leg) => (
                      <li key={`${leg.flightId}-${leg.cabinClass}`}>
                        {leg.flightNumber} ({formatCabinLabel(leg.cabinClass)}):{" "}
                        {leg.freeBags ?? 0} free bag(s), up to{" "}
                        {leg.maxBagWeightKg ?? "standard"} kg, extra weight{" "}
                        {formatMoney(leg.extraBaggagePricePerKg, leg.currency)}
                        /kg
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {policies?.bookingType === "HOTEL" && (
              <div className="stack-list">
                <div className="subcard">
                  <strong>Check-in &amp; check-out schedule</strong>
                  <p className="muted-copy">
                    Check-in from{" "}
                    <strong>{policies.policies.checkInTime}</strong> &bull;
                    Check-out by{" "}
                    <strong>{policies.policies.checkOutTime}</strong> (
                    {hotel?.timeZone})
                  </p>
                </div>
                <div className="subcard">
                  <strong>Hotel cancellation tiers</strong>
                  {policies.policies.cancellationPolicy.tiers.length === 0 ? (
                    <p className="muted-copy">
                      Non-refundable rate (0% refund on user cancellation).
                    </p>
                  ) : (
                    <ul className="plain-list">
                      {policies.policies.cancellationPolicy.tiers.map(
                        (tier, idx) => (
                          <li key={idx}>
                            Cancel at least{" "}
                            <strong>{tier.daysBefore} day(s)</strong> before
                            check-in:{" "}
                            <strong>{tier.refundPercentage}% refund</strong>
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {!isConfirmed && !isAlreadyCancelled && !isCompleted && !expired && (
              <div className="policy-acceptance-box">
                <Checkbox
                  label={`I have reviewed the final ${PLATFORM_CURRENCY} price, fees, and provider policies above, and I accept these terms.`}
                  checked={policyAccepted}
                  disabled={
                    busyAction !== "none" ||
                    Boolean(intent) ||
                    activePaymentStatus === "SUCCEEDED"
                  }
                  onChange={(event) => setPolicyAccepted(event.target.checked)}
                />
                {policyAcceptedAt && (
                  <p className="field-hint" role="status">
                    Policy acceptance recorded on{" "}
                    {formatDateTime(policyAcceptedAt)}.
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Payment states & Stripe integration */}
          <section className="card-panel" aria-labelledby="payment-heading">
            <h2 id="payment-heading">Payment &amp; confirmation</h2>

            {isDraftFlight && (
              <Notice error>
                This flight booking is still in DRAFT status and must be held
                before payment.
              </Notice>
            )}

            {isAlreadyCancelled && (
              <Notice error>
                This booking was cancelled and cannot be paid.
              </Notice>
            )}

            {expired && (
              <div className="payment-state-box payment-state-box--expired" role="alert">
                <h3>Reservation hold expired</h3>
                <p>
                  The 10-minute reservation hold has expired and the reserved{" "}
                  {bookingType === "FLIGHT" ? "seats" : "rooms"} have been
                  released back to inventory.
                </p>
                {(activePaymentStatus === "SUCCEEDED" ||
                  (bookingType === "FLIGHT" && flight?.paymentId) ||
                  (bookingType === "HOTEL" && hotel?.paymentId)) && (
                  <p className="form-notice warning-notice">
                    If your payment succeeded right as the hold expired, an
                    automatic full refund is issued according to platform rules.
                  </p>
                )}
                <div className="actions">
                  <Link href="/bookings" className="button">
                    Go to My bookings
                  </Link>
                  <Link href="/" className="text-link">
                    Start a new search
                  </Link>
                </div>
              </div>
            )}

            {showSuccessState && (
              <div
                className="payment-state-box payment-state-box--success"
                role="status"
              >
                <h3>
                  {isConfirmed
                    ? "Payment succeeded & booking confirmed"
                    : "Payment succeeded — finalizing booking"}
                </h3>
                <p>
                  {isConfirmed ? (
                    <>
                      Your reservation is confirmed
                      {bookingReference ? (
                        <>
                          {" "}
                          with reference <code>{bookingReference}</code>
                        </>
                      ) : null}
                      .
                    </>
                  ) : (
                    "Your payment succeeded. Confirming your reservation with the provider…"
                  )}
                </p>
                {paymentDetails && (
                  <dl className="summary-grid">
                    <div>
                      <dt>Amount paid</dt>
                      <dd>
                        {formatMoney(
                          paymentDetails.amount,
                          paymentDetails.currency,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Transaction ID</dt>
                      <dd>
                        <code>{paymentDetails.transactionId}</code>
                      </dd>
                    </div>
                    {paymentDetails.policyAcceptedAt && (
                      <div>
                        <dt>Policy accepted</dt>
                        <dd>
                          {formatDateTime(paymentDetails.policyAcceptedAt)}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
                <div className="actions">
                  {!isConfirmed && (
                    <button
                      type="button"
                      className="button"
                      disabled={busyAction !== "none"}
                      onClick={() => void refreshPaymentAndBooking()}
                    >
                      {busyAction === "confirm" || busyAction === "poll"
                        ? "Finalizing…"
                        : "Confirm & refresh"}
                    </button>
                  )}
                  <Link href={detailHref} className="button">
                    View booking details
                  </Link>
                  <Link href="/bookings" className="text-link">
                    All bookings
                  </Link>
                </div>
              </div>
            )}

            {showFailedState && (
              <div
                className="payment-state-box payment-state-box--failed"
                role="alert"
              >
                <h3>Payment failed</h3>
                <p>
                  {stripeError ||
                    "Your payment could not be processed. You can retry before your 10-minute hold expires."}
                </p>
                {paymentDetails && (
                  <p className="muted-copy">
                    Payment ID: <code>{paymentDetails.id}</code> &bull; Retry
                    attempts: {paymentDetails.retryCount}
                  </p>
                )}
                <div className="actions">
                  {activePaymentId && (
                    <button
                      type="button"
                      className="button"
                      disabled={busyAction !== "none"}
                      onClick={() => void handleRetryPayment()}
                    >
                      {busyAction === "retry"
                        ? "Preparing retry…"
                        : "Retry payment"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyAction !== "none"}
                    onClick={() => void refreshPaymentAndBooking()}
                  >
                    Refresh payment status
                  </button>
                </div>
              </div>
            )}

            {!expired &&
              !isConfirmed &&
              !isAlreadyCancelled &&
              !isCompleted &&
              !isDraftFlight &&
              !showSuccessState && (
                <>
                  <Notice error>{actionError}</Notice>

                  {!intent && !activePaymentId && (
                    <div className="actions">
                      <button
                        type="button"
                        className="button"
                        disabled={!policyAccepted || busyAction !== "none"}
                        onClick={() => void handleAcceptAndCreatePayment()}
                      >
                        {busyAction === "create"
                          ? "Preparing Stripe checkout…"
                          : `Accept policies & continue (${totalAmountLabel})`}
                      </button>
                    </div>
                  )}

                  {showPendingState && (
                    <div className="payment-state-box payment-state-box--pending">
                      <div className="subcard-row">
                        <div>
                          <h3>
                            {awaitingWebhook
                              ? "Payment submitted — awaiting confirmation"
                              : "Complete Stripe test-mode payment"}
                          </h3>
                          <p className="muted-copy">
                            Payment ID: <code>{activePaymentId}</code>
                            {paymentDetails
                              ? ` • Retries: ${paymentDetails.retryCount}`
                              : ""}
                          </p>
                        </div>
                        <StatusBadge status="PENDING" />
                      </div>

                      {awaitingWebhook && (
                        <p className="form-notice success-notice" role="status">
                          Waiting for Stripe webhook verification from NestJS…
                        </p>
                      )}

                      {intent?.clientSecret && stripePromise ? (
                        <Elements
                          stripe={stripePromise}
                          options={{
                            clientSecret: intent.clientSecret,
                            appearance: {
                              theme: "stripe",
                              variables: {
                                colorPrimary: "#102a43",
                                borderRadius: "6px",
                              },
                            },
                          }}
                        >
                          <StripePaymentForm
                            amountLabel={totalAmountLabel}
                            returnUrl={returnUrl}
                            disabled={expired || busyAction !== "none"}
                            onStripeError={(msg) => setStripeError(msg)}
                            onSubmitted={() => {
                              pollAttempts.current = 0;
                              setAwaitingWebhook(true);
                              void refreshPaymentAndBooking();
                            }}
                          />
                        </Elements>
                      ) : (
                        <div className="form-notice warning-notice">
                          {STRIPE_PUBLISHABLE_KEY
                            ? "Re-open payment retry to obtain a fresh Stripe Elements session."
                            : "Stripe PaymentIntent is active on the backend, and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not configured in this frontend environment to render the card widget."}
                        </div>
                      )}

                      <div className="actions" style={{ marginTop: "16px" }}>
                        <button
                          type="button"
                          disabled={busyAction !== "none"}
                          onClick={() => void refreshPaymentAndBooking()}
                        >
                          {busyAction === "poll"
                            ? "Checking…"
                            : "Refresh payment status"}
                        </button>
                        {activePaymentId && (
                          <button
                            type="button"
                            disabled={busyAction !== "none"}
                            onClick={() => void handleRetryPayment()}
                          >
                            {busyAction === "retry"
                              ? "Retrying…"
                              : "Retry payment"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
          </section>
        </div>

        {/* Price breakdown sidebar */}
        <aside className="checkout-sidebar" aria-label="Price summary">
          <div className="card-panel">
            <span className="section-kicker">PRICE BREAKDOWN</span>
            <h2>Final summary</h2>
            {flightBreakdown && (
              <dl className="price-rows">
                <div className="price-row">
                  <dt>
                    Flight fare ({flight?.seatCount} seat
                    {flight?.seatCount === 1 ? "" : "s"})
                  </dt>
                  <dd>
                    {formatMoney(
                      flightBreakdown.baseFareTotal,
                      flightBreakdown.currency,
                    )}
                  </dd>
                </div>
                {flightBreakdown.legs.map((leg) => (
                  <FareLines
                    key={`${leg.flightNumber}-${leg.route}`}
                    caption={`${leg.flightNumber} · ${leg.route}`}
                    lines={leg.fareLines}
                    currency={flightBreakdown.currency}
                  />
                ))}
                <div className="price-row">
                  <dt>Extra baggage fees</dt>
                  <dd>
                    {formatMoney(
                      flightBreakdown.baggageFeesTotal,
                      flightBreakdown.currency,
                    )}
                  </dd>
                </div>
                <div className="price-row">
                  <dt>Platform &amp; booking fees</dt>
                  <dd>{formatMoney(0, flightBreakdown.currency)}</dd>
                </div>
                <div className="price-row price-row--total">
                  <dt>Final total</dt>
                  <dd>
                    {formatMoney(
                      flightBreakdown.grandTotal,
                      flightBreakdown.currency,
                    )}
                  </dd>
                </div>
              </dl>
            )}

            {hotel && (
              <dl className="price-rows">
                {hotel.rooms.map((room) => (
                  <div key={room.roomId} className="price-row">
                    <dt>
                      {room.name} &times; {hotel.nights} night(s)
                    </dt>
                    <dd>{formatMoney(room.subtotal, hotel.total.currency)}</dd>
                  </div>
                ))}
                <div className="price-row">
                  <dt>Platform &amp; booking fees</dt>
                  <dd>{formatMoney(0, hotel.total.currency)}</dd>
                </div>
                <div className="price-row price-row--total">
                  <dt>Final total</dt>
                  <dd>
                    {formatMoney(hotel.total.amount, hotel.total.currency)}
                  </dd>
                </div>
              </dl>
            )}

            <p className="field-hint">
              PAY-04: All Triplify bookings, payments, and refunds are charged
              in {PLATFORM_CURRENCY}. Final amounts are locked on the server from your booking
              snapshot.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
