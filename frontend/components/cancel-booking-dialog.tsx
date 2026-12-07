"use client";

import { useEffect, useState } from "react";
import {
  bookingsApi,
  estimateFlightCancellationQuote,
  formatMoney,
  getFlightBookingId,
  type BookingType,
  type FlightBooking,
  type HotelBooking,
  type HotelCancellationQuote,
} from "@/lib/bookings";
import { ApiError } from "@/lib/api";
import { Checkbox, Dialog, Notice, Skeleton } from "./ui";

type TargetBooking =
  | { bookingType: "FLIGHT"; booking: FlightBooking }
  | { bookingType: "HOTEL"; booking: HotelBooking };

export function CancelBookingDialog({
  target,
  onClose,
  onCancelled,
}: {
  target: TargetBooking;
  onClose(): void;
  onCancelled(message: string): void;
}) {
  const [quote, setQuote] = useState<HotelCancellationQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(target.bookingType === "HOTEL");
  const [quoteError, setQuoteError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    if (target.bookingType !== "HOTEL") return;
    const controller = new AbortController();
    bookingsApi
      .getHotelCancellationQuote(target.booking.id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setQuote(data);
          setLoadingQuote(false);
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setQuoteError(
            cause instanceof ApiError
              ? cause.message
              : "Unable to calculate cancellation refund quote.",
          );
          setLoadingQuote(false);
        }
      });
    return () => controller.abort();
  }, [target]);

  const flightQuote =
    target.bookingType === "FLIGHT"
      ? estimateFlightCancellationQuote(target.booking)
      : null;

  const eligible =
    target.bookingType === "HOTEL"
      ? Boolean(quote?.eligible)
      : Boolean(flightQuote?.eligible);

  const refundPercentage =
    target.bookingType === "HOTEL"
      ? quote?.refundPercentage ?? 0
      : flightQuote?.refundPercentage ?? 0;

  const totalText =
    target.bookingType === "HOTEL"
      ? formatMoney(
          quote?.total ?? target.booking.total.amount,
          quote?.currency ?? target.booking.total.currency,
        )
      : formatMoney(target.booking.totalPrice, target.booking.currency);

  const refundAmountText =
    target.bookingType === "HOTEL"
      ? formatMoney(
          quote?.refundAmount ?? "0",
          quote?.currency ?? target.booking.total.currency,
        )
      : formatMoney(flightQuote?.refundAmount ?? 0, target.booking.currency);

  async function handleConfirm() {
    if (busy || !confirmed || !eligible) return;
    setBusy(true);
    setSubmitError("");
    try {
      if (target.bookingType === "HOTEL") {
        const updated = await bookingsApi.cancelHotel(target.booking.id);
        const refunded = updated.cancellation?.refundAmount ?? "0.00";
        const status = updated.cancellation?.refundStatus ?? "NOT_APPLICABLE";
        onCancelled(
          `Hotel reservation ${updated.reference ?? updated.id} cancelled. Refund estimate: ${formatMoney(refunded, updated.total.currency)} (${status}).`,
        );
      } else {
        const res = await bookingsApi.cancelFlight(
          getFlightBookingId(target.booking),
        );
        onCancelled(
          `Flight booking ${res.reference} cancelled. Refund estimate: ${formatMoney(res.refundAmount, res.currency)} (${res.refundStatus ?? "NOT_APPLICABLE"}).`,
        );
      }
    } catch (cause) {
      setSubmitError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to cancel booking. Please try again.",
      );
      setBusy(false);
    }
  }

  const labelType: BookingType = target.bookingType;
  const reference =
    target.bookingType === "HOTEL"
      ? target.booking.reference ?? target.booking.id
      : target.booking.reference;

  return (
    <Dialog
      title={`Cancel ${labelType === "HOTEL" ? "hotel" : "flight"} booking`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p className="muted-copy">
        Review the refund estimate for <strong>{reference}</strong> before
        confirming cancellation.
      </p>

      {loadingQuote ? (
        <Skeleton />
      ) : quoteError ? (
        <Notice error>{quoteError}</Notice>
      ) : (
        <div className="quote-card">
          {!eligible ? (
            <Notice error>
              {target.bookingType === "HOTEL"
                ? quote?.reason === "CHECK_IN_DATE_REACHED"
                  ? "Reservations can only be cancelled before the check-in date."
                  : "Only confirmed reservations can be cancelled."
                : flightQuote?.reason === "FLIGHT_ALREADY_DEPARTED"
                  ? "This flight has already departed and can no longer be cancelled."
                  : "Only confirmed bookings can be cancelled."}
            </Notice>
          ) : (
            <>
              <dl className="summary-grid">
                <div>
                  <dt>Total paid</dt>
                  <dd>{totalText}</dd>
                </div>
                <div>
                  <dt>Timing before travel</dt>
                  <dd>
                    {target.bookingType === "HOTEL"
                      ? `${quote?.daysBefore ?? 0} day(s) before check-in`
                      : `${Math.max(0, Math.floor(flightQuote?.hoursBefore ?? 0))} hour(s) before departure`}
                  </dd>
                </div>
                <div>
                  <dt>Policy refund tier</dt>
                  <dd>{refundPercentage}%</dd>
                </div>
                <div>
                  <dt>Estimated refund</dt>
                  <dd className="highlight-amount">{refundAmountText}</dd>
                </div>
              </dl>
              {refundPercentage === 0 && (
                <p className="form-notice warning-notice">
                  Under the provider&apos;s cancellation tiers, cancelling at this
                  time carries a 0% refund.
                </p>
              )}
              <Checkbox
                label="I confirm I want to permanently cancel this reservation and release my seats or rooms."
                checked={confirmed}
                disabled={busy}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
            </>
          )}
        </div>
      )}

      <Notice error>{submitError}</Notice>

      <div className="actions">
        <button type="button" disabled={busy} onClick={onClose}>
          Keep booking
        </button>
        <button
          type="button"
          className="button danger-solid"
          disabled={busy || loadingQuote || !eligible || !confirmed}
          onClick={handleConfirm}
        >
          {busy ? "Cancelling…" : "Confirm cancellation"}
        </button>
      </div>
    </Dialog>
  );
}
