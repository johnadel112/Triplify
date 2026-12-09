"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import {
  formatCabinLabel,
  formatMoney,
  getFlightBookingId,
  type FlightBooking,
} from "@/lib/bookings";
import {
  candidateStatus,
  changeRequest,
  changeSearch,
  flightChangeApi,
  hasChange,
  type ChangeCandidate,
} from "@/lib/flight-change";
import { flightsApi, formatLocalTime } from "@/lib/flights";
import { Dialog, EmptyState, Notice, Skeleton } from "./ui";

type LegContext = { airlineIds: string[]; perKg?: number; timeZone?: string };
type Results = { date: string; items?: ChangeCandidate[]; error?: string };

/**
 * FLT-27: move an upcoming confirmed booking to other flights on the same
 * airline, route, cabin and fare. Every leg can be kept or replaced.
 */
export function ChangeFlightDialog({
  booking,
  onClose,
  onChanged,
}: {
  booking: FlightBooking;
  onClose(): void;
  onChanged(updated: FlightBooking): void;
}) {
  const [context, setContext] = useState<LegContext[] | null>(null);
  const [dates, setDates] = useState(() =>
    booking.legs.map((leg) => leg.departureTime.slice(0, 10)),
  );
  const [results, setResults] = useState<Record<number, Results>>({});
  const [picked, setPicked] = useState<Record<number, ChangeCandidate | undefined>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // The booked flights' airline and baggage rate, used to explain eligibility.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      booking.legs.map((leg) =>
        flightsApi.details(leg.flightId, controller.signal).then(
          (flight) => ({
            airlineIds: flight.airline?.id ? [flight.airline.id] : [],
            perKg: (flight as { extraBaggagePricePerKg?: number }).extraBaggagePricePerKg,
            timeZone: flight.departure.timeZone,
          }),
          () => ({ airlineIds: [] as string[] }),
        ),
      ),
    ).then((list) => {
      if (!controller.signal.aborted) setContext(list);
    });
    return () => controller.abort();
  }, [booking.legs]);

  async function search(index: number) {
    const date = dates[index];
    if (!date) return;
    setResults((r) => ({ ...r, [index]: { date } }));
    try {
      const response = await flightsApi.search(changeSearch(booking, index, date));
      setResults((r) => ({ ...r, [index]: { date, items: response.outbound } }));
    } catch (cause) {
      setResults((r) => ({
        ...r,
        [index]: {
          date,
          error: cause instanceof ApiError ? cause.message : "Flight search is unavailable.",
        },
      }));
    }
  }

  const replacements = Object.fromEntries(
    Object.entries(picked).map(([i, flight]) => [Number(i), flight?._id]),
  );
  const changed = hasChange(booking, replacements);

  async function submit() {
    if (busy || !changed) return;
    setBusy(true);
    setError("");
    try {
      const updated = await flightChangeApi.change(
        getFlightBookingId(booking),
        changeRequest(booking, replacements),
      );
      onChanged(updated);
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : "Unable to change this booking.",
      );
      setConfirming(false);
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={`Change flights · ${booking.reference}`}
      className="wide-dialog"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p className="muted-copy">
        You can move to another flight on the <strong>same airline, route and cabin</strong>{" "}
        when the fare, including baggage, is <strong>exactly the same</strong>. Your
        payment and cancellation policy stay as they are. A different fare needs a new
        booking. Seat choices are cleared, so you can choose seats again afterwards.
      </p>
      {!context ? (
        <Skeleton />
      ) : (
        booking.legs.map((leg, index) => {
          const state = results[index];
          const previousArrival =
            index > 0 ? (picked[index - 1]?.arrivalTimeUtc ?? booking.legs[index - 1].arrivalTime) : undefined;
          return (
            <section className="change-leg" key={`${leg.flightId}-${index}`}>
              <h3>
                {booking.legs.length > 1 ? (index === 0 ? "Outbound · " : "Return · ") : ""}
                {leg.departureAirport} → {leg.arrivalAirport} · {formatCabinLabel(leg.cabinClass)}
              </h3>
              <p className="muted-copy">
                Booked: <strong>{leg.flightNumber}</strong>, departs{" "}
                {formatLocalTime(leg.departureTime, context[index]?.timeZone)} · leg total{" "}
                {formatMoney(leg.legTotal, booking.currency)}
              </p>
              <form
                className="change-search"
                onSubmit={(event) => {
                  event.preventDefault();
                  void search(index);
                }}
              >
                <div className="field">
                  <label htmlFor={`change-date-${index}`}>Departure date</label>
                  <input
                    id={`change-date-${index}`}
                    type="date"
                    value={dates[index]}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(event) =>
                      setDates((d) => d.map((v, i) => (i === index ? event.target.value : v)))
                    }
                  />
                </div>
                <button type="submit" className="button button-small" disabled={busy || !dates[index]}>
                  Find flights
                </button>
              </form>

              {state && !state.items && !state.error && <Skeleton />}
              <Notice error>{state?.error}</Notice>
              {state?.items && state.items.length === 0 && (
                <EmptyState>No flights on this route and date have enough seats.</EmptyState>
              )}
              {state?.items && state.items.length > 0 && (
                <fieldset className="change-options">
                  <legend className="sr-only">Replacement for {leg.flightNumber}</legend>
                  <label className="change-option">
                    <input
                      type="radio"
                      name={`leg-${index}`}
                      checked={!picked[index]}
                      onChange={() => setPicked((p) => ({ ...p, [index]: undefined }))}
                    />
                    <span>Keep {leg.flightNumber}</span>
                  </label>
                  {state.items.map((flight) => {
                    const status = candidateStatus({
                      booking,
                      legIndex: index,
                      candidate: flight,
                      airlineIds: context[index]?.airlineIds,
                      currentPerKg: context[index]?.perKg,
                      previousArrival,
                    });
                    return (
                      <label
                        key={flight._id}
                        className={`change-option${status.eligible ? "" : " is-disabled"}`}
                      >
                        <input
                          type="radio"
                          name={`leg-${index}`}
                          disabled={!status.eligible || busy}
                          checked={picked[index]?._id === flight._id}
                          onChange={() => setPicked((p) => ({ ...p, [index]: flight }))}
                        />
                        <span>
                          <strong>{flight.flightNumber}</strong> · departs{" "}
                          {formatLocalTime(flight.departureTimeUtc, context[index]?.timeZone)}
                          {status.legTotal !== undefined && (
                            <> · {formatMoney(status.legTotal, booking.currency)}</>
                          )}
                        </span>
                        <span className={`badge ${status.eligible ? "badge-success" : ""}`}>
                          {status.eligible ? "Same fare" : status.reason}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              )}
            </section>
          );
        })
      )}

      <Notice error>{error}</Notice>
      {confirming ? (
        <div className="confirm-strip" role="alert">
          <p>
            Move this booking to{" "}
            {booking.legs
              .map((leg, i) => picked[i]?.flightNumber ?? leg.flightNumber)
              .join(" and ")}
            ? Your seats will be released.
          </p>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => setConfirming(false)}>
              Back
            </button>
            <button type="button" className="button" disabled={busy} onClick={() => void submit()}>
              {busy ? "Changing…" : "Confirm change"}
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="button"
            disabled={!changed || busy}
            onClick={() => setConfirming(true)}
          >
            Review change
          </button>
        </div>
      )}
    </Dialog>
  );
}
