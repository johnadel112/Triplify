"use client";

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
import { StayReview } from "@/components/hotels/stay-review";
import { Breadcrumbs, Notice, Skeleton, Toast } from "@/components/ui";
import {
  bookingsApi,
  formatDateTime,
  formatMoney,
  isHoldExpired,
  paymentsApi,
  type HotelBooking,
  type PaymentDetails,
  type RefundDetails,
} from "@/lib/bookings";
import { ApiError } from "@/lib/api";

function HotelBookingDetailContent() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;

  const [booking, setBooking] = useState<HotelBooking | null>(null);
  const [payment, setPayment] = useState<PaymentDetails | null>(null);
  const [refund, setRefund] = useState<RefundDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [showCancel, setShowCancel] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [refundBusy, setRefundBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    bookingsApi
      .getHotel(bookingId, controller.signal)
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
        if (data.cancellation?.refundId) {
          paymentsApi
            .getRefund(data.cancellation.refundId, controller.signal)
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
              : "Unable to load hotel reservation.",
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

  async function handleConfirmNow() {
    if (!booking || confirmBusy) return;
    setConfirmBusy(true);
    setActionError("");
    try {
      const updated = await bookingsApi.confirmHotel(booking.id);
      setBooking(updated);
      setToast(
        `Reservation confirmed (${updated.reference ?? updated.id}).`,
      );
    } catch (cause) {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to confirm hotel reservation.",
      );
      reloadDetails();
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleRetryRefund() {
    if (!booking || refundBusy) return;
    setRefundBusy(true);
    setActionError("");
    try {
      const res = await paymentsApi.processRefund({
        bookingId: booking.id,
        bookingType: "HOTEL",
        reason: "USER_CANCELLATION",
        daysBefore: booking.cancellation?.daysBefore,
      });
      if ("refundId" in res) {
        setToast(`Refund status updated: ${res.status}.`);
      } else {
        setToast(res.message);
      }
      reloadDetails();
    } catch (cause) {
      setActionError(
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
            { label: "Hotel details" },
          ]}
        />
        <h1>Hotel reservation unavailable</h1>
        <Notice error>{error || "Reservation not found."}</Notice>
        <Link href="/bookings" className="button">
          Back to My bookings
        </Link>
      </div>
    );
  }

  const expired = isHoldExpired(booking.holdExpiresAt, booking.status);

  return (
    <div className="container page-space">
      <Breadcrumbs
        items={[
          { label: "Triplify", href: "/" },
          { label: "My bookings", href: "/bookings" },
          { label: booking.reference ?? booking.hotel.name },
        ]}
      />

      <div className="page-header-row">
        <div>
          <span className="section-kicker">HOTEL RESERVATION</span>
          <h1>{booking.hotel.name}</h1>
          <p className="lede">
            Reference:{" "}
            <code>{booking.reference ?? "Issued upon payment"}</code> &bull;{" "}
            {booking.checkInDate} &rarr; {booking.checkOutDate} ({booking.nights}{" "}
            night{booking.nights === 1 ? "" : "s"})
          </p>
        </div>
        <div className="checkout-status-cluster">
          <StatusBadge status={expired ? "EXPIRED" : booking.status} />
          {booking.cancellation?.refundStatus && (
            <RefundStatusBadge status={booking.cancellation.refundStatus} />
          )}
        </div>
      </div>

      <Toast message={toast} onDismiss={() => setToast("")} />
      <Notice error>{actionError}</Notice>

      {booking.status === "PENDING_PAYMENT" && booking.holdExpiresAt && (
        <HoldCountdown holdExpiresAt={booking.holdExpiresAt} />
      )}

      <div className="actions" style={{ marginBottom: "24px" }}>
        {booking.status === "PENDING_PAYMENT" && !expired && (
          <>
            <Link
              href={`/checkout?type=HOTEL&bookingId=${booking.id}`}
              className="button"
            >
              Complete checkout
            </Link>
            <button
              type="button"
              disabled={confirmBusy}
              onClick={() => void handleConfirmNow()}
            >
              {confirmBusy ? "Checking…" : "Check & confirm payment"}
            </button>
          </>
        )}
        {booking.status === "CONFIRMED" && booking.canCancel && (
          <button
            type="button"
            className="danger-button"
            onClick={() => setShowCancel(true)}
          >
            Cancel reservation
          </button>
        )}
        <Link href="/bookings" className="text-link">
          Back to My bookings
        </Link>
      </div>

      <div className="detail-grid">
        <section className="card-panel">
          <h2>Stay &amp; rooms</h2>
          <p className="muted-copy">
            Guests: {booking.guests.adults} adult(s), {booking.guests.children}{" "}
            child(ren) &bull; Time zone: {booking.timeZone}
          </p>
          <div className="stack-list">
            {booking.rooms.map((room) => (
              <div key={room.roomId} className="subcard">
                <div className="subcard-row">
                  <strong>
                    {room.name} ({room.type})
                  </strong>
                  <strong>
                    {formatMoney(room.subtotal, booking.total.currency)}
                  </strong>
                </div>
                <p className="muted-copy">
                  {room.beds} bed(s) &bull; {room.adults} adult(s),{" "}
                  {room.children} child(ren) &bull;{" "}
                  {formatMoney(room.pricePerNight, booking.total.currency)} /
                  night
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="card-panel">
          <h2>Price &amp; payment</h2>
          <dl className="price-rows">
            {booking.rooms.map((room) => (
              <div key={room.roomId} className="price-row">
                <dt>
                  {room.name} &times; {booking.nights} night(s)
                </dt>
                <dd>{formatMoney(room.subtotal, booking.total.currency)}</dd>
              </div>
            ))}
            <div className="price-row price-row--total">
              <dt>Total</dt>
              <dd>{formatMoney(booking.total.amount, booking.total.currency)}</dd>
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
          <h2>Hotel policy</h2>
          <p className="muted-copy">
            Check-in: <strong>{booking.policy.checkInTime}</strong> &bull;
            Check-out: <strong>{booking.policy.checkOutTime}</strong>
          </p>
          {booking.policy.cancellationTiers.length === 0 ? (
            <p className="muted-copy">Non-refundable rate.</p>
          ) : (
            <ul className="plain-list">
              {booking.policy.cancellationTiers.map((tier, idx) => (
                <li key={idx}>
                  &ge; {tier.daysBefore} day(s) before check-in:{" "}
                  <strong>{tier.refundPercentage}% refund</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        {booking.status === "COMPLETED" && (
          <StayReview
            key={booking.review?.id ?? "new"}
            bookingId={booking.id}
            review={booking.review ?? null}
            onChanged={reloadDetails}
          />
        )}

        {booking.status === "CANCELLED" && booking.cancellation && (
          <section className="card-panel">
            <div className="subcard-row">
              <h2>Cancellation &amp; refund</h2>
              <RefundStatusBadge status={booking.cancellation.refundStatus} />
            </div>
            <dl className="summary-grid" style={{ marginTop: "12px" }}>
              <div>
                <dt>Cancelled at</dt>
                <dd>{formatDateTime(booking.cancelledAt)}</dd>
              </div>
              <div>
                <dt>Days before check-in</dt>
                <dd>{booking.cancellation.daysBefore}</dd>
              </div>
              <div>
                <dt>Policy tier applied</dt>
                <dd>{booking.cancellation.refundPercentage}%</dd>
              </div>
              <div>
                <dt>Refund amount</dt>
                <dd>
                  {formatMoney(
                    booking.cancellation.refundAmount,
                    booking.total.currency,
                  )}
                </dd>
              </div>
              {refund?.stripeRefundId && (
                <div>
                  <dt>Stripe refund ID</dt>
                  <dd>
                    <code>{refund.stripeRefundId}</code>
                  </dd>
                </div>
              )}
            </dl>
            <div className="actions" style={{ marginTop: "12px" }}>
              <button
                type="button"
                disabled={refundBusy}
                onClick={() => reloadDetails()}
              >
                Refresh refund status
              </button>
              {booking.cancellation.refundStatus === "FAILED" && (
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
          </section>
        )}
      </div>

      {showCancel && (
        <CancelBookingDialog
          target={{ bookingType: "HOTEL", booking }}
          onClose={() => setShowCancel(false)}
          onCancelled={(message) => {
            setShowCancel(false);
            setToast(message);
            reloadDetails();
          }}
        />
      )}
    </div>
  );
}

export default function HotelBookingDetailPage() {
  return (
    <ProtectedRoute>
      <HotelBookingDetailContent />
    </ProtectedRoute>
  );
}
