"use client";

import { FareLines } from "@/components/flights/fare-lines";
import { AirportTime } from "@/components/flights/airport-time";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/protected-route";
import {
  HoldCountdown,
  RefundStatusBadge,
  StatusBadge,
} from "@/components/booking-status-badge";
import { CancelBookingDialog } from "@/components/cancel-booking-dialog";
import { ChangeFlightDialog } from "@/components/change-flight-dialog";
import { BookingSeatsDialog } from "@/components/booking-seats-dialog";
import { canChangeBooking } from "@/lib/flight-change";
import {
  Breadcrumbs,
  Dialog,
  Notice,
  Skeleton,
  Toast,
} from "@/components/ui";
import {
  bookingsApi,
  computeFlightPriceBreakdown,
  estimateFlightCancellationQuote,
  formatCabinLabel,
  formatDateTime,
  formatMoney,
  getFlightBookingId,
  isHoldExpired,
  paymentsApi,
  type FlightBooking,
  type FlightETicket,
  type PaymentDetails,
  type RefundDetails,
} from "@/lib/bookings";
import { ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/itinerary-bookings";

function FlightBookingDetailContent() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;

  const [booking, setBooking] = useState<FlightBooking | null>(null);
  const [payment, setPayment] = useState<PaymentDetails | null>(null);
  const [refund, setRefund] = useState<RefundDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [toast, setToast] = useState("");

  const [showCancel, setShowCancel] = useState(false);
  const [showChange, setShowChange] = useState(false);
  const [showSeats, setShowSeats] = useState(false);
  const [ticket, setTicket] = useState<FlightETicket | null>(null);
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketError, setTicketError] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    bookingsApi
      .getFlight(bookingId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setBooking(data);
        setError("");

        if (data.paymentId) {
          paymentsApi
            .getPayment(data.paymentId, controller.signal)
            .then((p) => {
              if (!controller.signal.aborted) setPayment(p);
            })
            .catch(() => {});
        }
        if (data.refundId) {
          paymentsApi
            .getRefund(data.refundId, controller.signal)
            .then((r) => {
              if (!controller.signal.aborted) setRefund(r);
            })
            .catch(() => {});
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof ApiError
              ? cause.message
              : "Unable to load flight reservation.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [bookingId, revision]);

  function reloadDetails() {
    setRevision((v) => v + 1);
  }

  // FLT-23: the e-ticket PDF is fetched as a Blob so the session cookies and refresh apply.
  async function downloadETicketPdf() {
    if (!booking) return;
    setPdfBusy(true);
    setError("");
    try {
      saveBlob(await bookingsApi.getFlightETicketPdf(id), `e-ticket-${booking.reference}.pdf`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The e-ticket PDF could not be created.");
    } finally {
      setPdfBusy(false);
    }
  }

  async function openETicket() {
    if (!booking || ticketBusy) return;
    setTicketBusy(true);
    setTicketError("");
    try {
      const data = await bookingsApi.getFlightETicket(
        getFlightBookingId(booking),
      );
      setTicket(data);
    } catch (cause) {
      setTicketError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to load e-ticket.",
      );
    } finally {
      setTicketBusy(false);
    }
  }

  async function handleRetryRefund() {
    if (!booking || refundBusy) return;
    setRefundBusy(true);
    setRefundError("");
    try {
      const res = await paymentsApi.processRefund({
        bookingId: getFlightBookingId(booking),
        bookingType: "FLIGHT",
        reason:
          booking.cancelledBy === "PROVIDER"
            ? "PROVIDER_CANCELLATION"
            : "USER_CANCELLATION",
      });
      if ("refundId" in res) {
        setToast(`Refund status updated: ${res.status}.`);
      } else {
        setToast(res.message);
      }
      reloadDetails();
    } catch (cause) {
      setRefundError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to retry refund right now.",
      );
    } finally {
      setRefundBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="container page-space">
        <Skeleton />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="container page-space">
        <Breadcrumbs
          items={[
            { label: "Triplify", href: "/" },
            { label: "My bookings", href: "/bookings" },
            { label: "Flight details" },
          ]}
        />
        <h1>Flight reservation unavailable</h1>
        <Notice error>{error || "Booking not found."}</Notice>
        <Link href="/bookings" className="button">
          Back to My bookings
        </Link>
      </div>
    );
  }

  const id = getFlightBookingId(booking);
  const expired = isHoldExpired(booking.holdExpiresAt, booking.status);
  const cancelQuote = estimateFlightCancellationQuote(booking);
  const breakdown = computeFlightPriceBreakdown(booking);

  return (
    <div className="container page-space">
      <Breadcrumbs
        items={[
          { label: "Triplify", href: "/" },
          { label: "My bookings", href: "/bookings" },
          { label: `Flight ${booking.reference}` },
        ]}
      />

      <div className="page-header-row">
        <div>
          <span className="section-kicker">FLIGHT RESERVATION</span>
          <h1>Booking {booking.reference}</h1>
          <p className="lede">
            {booking.legs
              .map((l) => `${l.departureAirport} → ${l.arrivalAirport}`)
              .join(" • ")}
          </p>
        </div>
        <div className="checkout-status-cluster">
          <StatusBadge status={expired ? "EXPIRED" : booking.status} />
          {booking.refundStatus && (
            <RefundStatusBadge status={booking.refundStatus} />
          )}
        </div>
      </div>

      <Toast message={toast} onDismiss={() => setToast("")} />
      <Notice error>{ticketError}</Notice>

      {booking.status === "PENDING" && booking.holdExpiresAt && (
        <HoldCountdown holdExpiresAt={booking.holdExpiresAt} />
      )}

      <div className="actions" style={{ marginBottom: "24px" }}>
        {booking.status === "PENDING" && !expired && (
          <Link href={`/checkout?type=FLIGHT&bookingId=${id}`} className="button">
            Proceed to checkout
          </Link>
        )}
        {booking.status === "CONFIRMED" && (
          <button
            type="button"
            className="button"
            disabled={ticketBusy}
            onClick={() => void openETicket()}
          >
            {ticketBusy ? "Loading e-ticket…" : "View e-ticket"}
          </button>
        )}
        {booking.status === "CONFIRMED" && (
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void downloadETicketPdf()}
          >
            {pdfBusy ? "Preparing PDF…" : "Download e-ticket (PDF)"}
          </button>
        )}
        {canChangeBooking(booking) && (
          <button type="button" onClick={() => setShowChange(true)}>
            Change flight
          </button>
        )}
        {canChangeBooking(booking) && (
          <button type="button" onClick={() => setShowSeats(true)}>
            Choose seats
          </button>
        )}
        {booking.status === "CONFIRMED" && cancelQuote.eligible && (
          <button
            type="button"
            className="danger-button"
            onClick={() => setShowCancel(true)}
          >
            Cancel booking
          </button>
        )}
        <Link href="/bookings" className="text-link">
          Back to My bookings
        </Link>
      </div>

      <div className="detail-grid">
        <section className="card-panel">
          <h2>Flight legs</h2>
          <div className="stack-list">
            {booking.legs.map((leg, idx) => (
              <div key={`${leg.flightId}-${idx}`} className="subcard">
                <div className="subcard-row">
                  <strong>
                    {leg.flightNumber}: {leg.departureAirport} &rarr;{" "}
                    {leg.arrivalAirport}
                  </strong>
                  <span className="badge">{formatCabinLabel(leg.cabinClass)}</span>
                </div>
                <p className="muted-copy">
                  Departs: <AirportTime iso={leg.departureTime} airport={leg.departureAirport} /> &bull; Arrives:{" "}
                  <AirportTime iso={leg.arrivalTime} airport={leg.arrivalAirport} />
                </p>
                <p className="muted-copy">
                  Fare: {formatMoney(leg.farePerSeat, booking.currency)} / seat
                  &bull; Baggage fee:{" "}
                  {formatMoney(leg.baggageCost, booking.currency)} &bull; Leg
                  total: {formatMoney(leg.legTotal, booking.currency)}
                </p>
                {leg.selectedSeats && leg.selectedSeats.length > 0 && (
                  <p className="muted-copy">
                    Selected seats: <code>{leg.selectedSeats.join(", ")}</code>
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="card-panel">
          <h2>Price &amp; payment</h2>
          <dl className="price-rows">
            <div className="price-row">
              <dt>Base flight fare ({booking.seatCount} seat(s))</dt>
              <dd>{formatMoney(breakdown.baseFareTotal, breakdown.currency)}</dd>
            </div>
            {breakdown.legs.map((leg) => (
              <FareLines
                key={`${leg.flightNumber}-${leg.route}`}
                caption={`${leg.flightNumber} · ${leg.route}`}
                lines={leg.fareLines}
                currency={breakdown.currency}
              />
            ))}
            <div className="price-row">
              <dt>Extra baggage fees</dt>
              <dd>
                {formatMoney(breakdown.baggageFeesTotal, breakdown.currency)}
              </dd>
            </div>
            <div className="price-row price-row--total">
              <dt>Total</dt>
              <dd>{formatMoney(breakdown.grandTotal, breakdown.currency)}</dd>
            </div>
          </dl>

          {payment && (
            <div className="subcard" style={{ marginTop: "16px" }}>
              <div className="subcard-row">
                <strong>Payment record</strong>
                <StatusBadge status={payment.status} />
              </div>
              <dl className="summary-grid" style={{ marginTop: "10px" }}>
                <div>
                  <dt>Transaction ID</dt>
                  <dd>
                    <code>{payment.transactionId}</code>
                  </dd>
                </div>
                <div>
                  <dt>Policy accepted</dt>
                  <dd>{formatDateTime(payment.policyAcceptedAt)}</dd>
                </div>
                <div>
                  <dt>Retry count</dt>
                  <dd>{payment.retryCount}</dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        <section className="card-panel">
          <h2>Passengers</h2>
          {booking.passengers.length === 0 ? (
            <p className="muted-copy">No passenger records stored.</p>
          ) : (
            <div className="stack-list">
              {booking.passengers.map((p, idx) => (
                <div key={`${p.passportNumber}-${idx}`} className="subcard">
                  <strong>
                    {p.firstName} {p.lastName}
                  </strong>{" "}
                  <span className="badge">{p.type}</span>
                  <p className="muted-copy">
                    Passport: <code>{p.passportNumber}</code> &bull; Extra bags:{" "}
                    {p.extraBags ?? 0} &bull; Extra weight:{" "}
                    {p.extraBaggageKg ?? 0} kg
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card-panel">
          <h2>Cancellation policy &amp; refund status</h2>
          {booking.cancellationPolicy.length === 0 ? (
            <p className="muted-copy">
              No refundable cancellation tiers configured for this booking.
            </p>
          ) : (
            <ul className="plain-list">
              {booking.cancellationPolicy.map((tier, idx) => (
                <li key={idx}>
                  &ge; {tier.hoursBeforeDeparture} hours before departure:{" "}
                  <strong>{tier.refundPercentage}% refund</strong>
                </li>
              ))}
            </ul>
          )}

          {booking.status === "CONFIRMED" && cancelQuote.eligible && (
            <p className="field-hint" style={{ marginTop: "12px" }}>
              Current cancellation estimate:{" "}
              <strong>
                {cancelQuote.refundPercentage}% (
                {formatMoney(cancelQuote.refundAmount, cancelQuote.currency)})
              </strong>
            </p>
          )}

          {booking.status === "CANCELLED" && (
            <div className="subcard" style={{ marginTop: "14px" }}>
              <div className="subcard-row">
                <strong>Refund status</strong>
                <RefundStatusBadge status={booking.refundStatus} />
              </div>
              <dl className="summary-grid" style={{ marginTop: "10px" }}>
                <div>
                  <dt>Cancelled at</dt>
                  <dd>{formatDateTime(booking.cancelledAt)}</dd>
                </div>
                <div>
                  <dt>Refund amount</dt>
                  <dd>
                    {formatMoney(booking.refundAmount ?? 0, booking.currency)}
                  </dd>
                </div>
                {refund && (
                  <>
                    <div>
                      <dt>Refund percentage</dt>
                      <dd>{refund.refundPercentage}%</dd>
                    </div>
                    {refund.stripeRefundId && (
                      <div>
                        <dt>Stripe refund ID</dt>
                        <dd>
                          <code>{refund.stripeRefundId}</code>
                        </dd>
                      </div>
                    )}
                  </>
                )}
              </dl>
              <Notice error>{refundError}</Notice>
              <div className="actions" style={{ marginTop: "10px" }}>
                <button
                  type="button"
                  disabled={refundBusy}
                  onClick={() => reloadDetails()}
                >
                  Refresh refund status
                </button>
                {booking.refundStatus === "FAILED" && (
                  <button
                    type="button"
                    className="button button-small"
                    disabled={refundBusy}
                    onClick={() => void handleRetryRefund()}
                  >
                    {refundBusy ? "Retrying…" : "Retry refund"}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {showCancel && (
        <CancelBookingDialog
          target={{ bookingType: "FLIGHT", booking }}
          onClose={() => setShowCancel(false)}
          onCancelled={(message) => {
            setShowCancel(false);
            setToast(message);
            reloadDetails();
          }}
        />
      )}

      {showChange && (
        <ChangeFlightDialog
          booking={booking}
          onClose={() => setShowChange(false)}
          onChanged={(updated) => {
            setShowChange(false);
            setBooking(updated);
            setToast(
              `Booking ${updated.reference} now uses ${updated.legs.map((l) => l.flightNumber).join(" and ")}. Choose seats for your new flights.`,
            );
            reloadDetails();
            setShowSeats(true);
          }}
        />
      )}

      {showSeats && (
        <BookingSeatsDialog
          booking={booking}
          onClose={() => setShowSeats(false)}
          onSaved={() => {
            setShowSeats(false);
            setToast("Seats saved.");
            reloadDetails();
          }}
        />
      )}

      {ticket && (
        <Dialog
          title={`E-Ticket: ${ticket.reference}`}
          onClose={() => setTicket(null)}
        >
          <p className="muted-copy">
            Issued: {formatDateTime(ticket.issuedAt)} &bull; Total paid:{" "}
            <strong>{formatMoney(ticket.totalPaid, ticket.currency)}</strong>
          </p>
          <div className="stack-list">
            {ticket.legs.map((leg, i) => (
              <div key={i} className="subcard">
                <strong>
                  {leg.flightNumber}: {leg.from} &rarr; {leg.to}
                </strong>{" "}
                <span className="badge">{formatCabinLabel(leg.cabinClass)}</span>
                <p className="muted-copy">
                  Departure (airport local): <strong>{leg.departureLocal}</strong>
                  <br />
                  Arrival (airport local): <strong>{leg.arrivalLocal}</strong>
                </p>
                {leg.selectedSeats.length > 0 && (
                  <p className="muted-copy">
                    Seats: <code>{leg.selectedSeats.join(", ")}</code>
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="subcard" style={{ marginTop: "12px" }}>
            <strong>Passengers</strong>
            <ul className="plain-list">
              {ticket.passengers.map((p, idx) => (
                <li key={idx}>
                  {p.name} ({p.type}) &bull; Extra bags: {p.extraBags}, Extra
                  weight: {p.extraBaggageKg} kg
                </li>
              ))}
            </ul>
          </div>
          <div className="actions">
            <button type="button" className="button" onClick={() => setTicket(null)}>
              Close e-ticket
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export default function FlightBookingDetailPage() {
  return (
    <ProtectedRoute>
      <FlightBookingDetailContent />
    </ProtectedRoute>
  );
}
