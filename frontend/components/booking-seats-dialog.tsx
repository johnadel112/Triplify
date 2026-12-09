"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { formatCabinLabel, getFlightBookingId, type FlightBooking } from "@/lib/bookings";
import { flightsApi, type BookingSeatMap } from "@/lib/flights";
import { seatMapFromBackend } from "@/lib/seats/from-backend";
import { SeatPicker } from "./seats/seat-picker";
import { Dialog, Notice, Skeleton } from "./ui";

/**
 * FLT-28 on an existing booking: choose one seat per seated passenger on each
 * flight, for example after a change (FLT-27) released the earlier seats.
 */
export function BookingSeatsDialog({
  booking,
  onClose,
  onSaved,
}: {
  booking: FlightBooking;
  onClose(): void;
  onSaved(): void;
}) {
  const bookingId = getFlightBookingId(booking);
  const [maps, setMaps] = useState<{ list?: BookingSeatMap[]; error?: string }>({});
  const [choice, setChoice] = useState<Record<number, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(booking.legs.map((_, i) => flightsApi.seatMap(bookingId, i, controller.signal))).then(
      (list) => {
        if (controller.signal.aborted) return;
        setMaps({ list });
        setChoice(
          Object.fromEntries(
            list.map((m) => [m.legIndex, m.seats.filter((s) => s.selected).map((s) => s.seat)]),
          ),
        );
      },
      (cause) => {
        if (!controller.signal.aborted)
          setMaps({
            error: cause instanceof ApiError ? cause.message : "Seat maps are unavailable right now.",
          });
      },
    );
    return () => controller.abort();
  }, [booking.legs, bookingId]);

  const withSeats = (maps.list ?? []).filter((m) => m.seats.length > 0);
  const ready = withSeats.filter((m) => (choice[m.legIndex] ?? []).length === booking.seatCount);
  const incomplete = withSeats.some((m) => {
    const n = (choice[m.legIndex] ?? []).length;
    return n > 0 && n !== booking.seatCount;
  });

  async function save() {
    if (saving || !ready.length) return;
    setSaving(true);
    setError("");
    try {
      for (const map of ready)
        await flightsApi.selectSeats(bookingId, map.legIndex, choice[map.legIndex]);
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save your seats.");
      setSaving(false);
    }
  }

  return (
    <Dialog title={`Choose seats · ${booking.reference}`} className="wide-dialog" onClose={() => !saving && onClose()}>
      {!maps.list && !maps.error && <Skeleton />}
      <Notice error>{maps.error}</Notice>
      {maps.list && !withSeats.length && (
        <p>This airline has not published a seat map for these flights, so seats are assigned at check-in.</p>
      )}
      {withSeats.map((map) => {
        const leg = booking.legs[map.legIndex];
        return (
          <div className="card-panel" key={map.legIndex}>
            <h3>
              {leg.flightNumber} · {leg.departureAirport} → {leg.arrivalAirport} ·{" "}
              {formatCabinLabel(map.cabinClass)}
            </h3>
            <SeatPicker
              map={seatMapFromBackend(map, leg.flightId)}
              route={null}
              required={booking.seatCount}
              selected={choice[map.legIndex] ?? []}
              onChange={(seats) => setChoice((c) => ({ ...c, [map.legIndex]: seats }))}
              disabled={saving}
              caption={`Seats on flight ${leg.flightNumber}`}
            />
          </div>
        );
      })}
      <Notice error>{error}</Notice>
      {incomplete && (
        <p className="field-hint">Choose one seat for each seated passenger on a flight, or clear it to skip.</p>
      )}
      <div className="actions">
        <button type="button" disabled={saving} onClick={onClose}>
          Close
        </button>
        {withSeats.length > 0 && (
          <button type="button" className="button" disabled={saving || incomplete || !ready.length} onClick={() => void save()}>
            {saving ? "Saving seats…" : "Save seats"}
          </button>
        )}
      </div>
    </Dialog>
  );
}
