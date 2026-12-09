"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { bookingsApi, formatDateTime } from "@/lib/bookings";
import {
  attachableBookings,
  itineraryBookingsApi,
  optionValue,
  parseOptionValue,
  pdfFileName,
  saveBlob,
  type AttachableBooking,
  type BookingAttachment,
} from "@/lib/itinerary-bookings";
import { Badge, Button, ConfirmDialog, EmptyState, Notice, Select, Skeleton } from "@/components/ui";

/** ITN-28: download the owner's itinerary as a PDF, fetched as a Blob so cookies and refresh apply. */
export function ItineraryPdfButton({ itineraryId }: { itineraryId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      saveBlob(await itineraryBookingsApi.pdf(itineraryId), pdfFileName(itineraryId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The PDF could not be created.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pdf-download">
      <Button type="button" className="button-light" onClick={() => void download()} disabled={busy}>
        {busy ? "Preparing PDF…" : "Download PDF"}
      </Button>
      <Notice error>{error}</Notice>
    </div>
  );
}

/** ITN-27: the owner's confirmed bookings attached to this itinerary. Private to the owner. */
export function ItineraryBookings({ itineraryId }: { itineraryId: string }) {
  const [items, setItems] = useState<BookingAttachment[] | null>(null);
  const [options, setOptions] = useState<AttachableBooking[]>([]);
  const [choice, setChoice] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [detaching, setDetaching] = useState<BookingAttachment | null>(null);
  const [detachBusy, setDetachBusy] = useState(false);
  const [detachError, setDetachError] = useState("");

  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((r) => r + 1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      itineraryBookingsApi.list(itineraryId, signal),
      bookingsApi.listFlights("upcoming", 1, 50, signal),
      bookingsApi.listFlights("past", 1, 50, signal),
      bookingsApi.listHotels("UPCOMING", 1, signal),
      bookingsApi.listHotels("PAST", 1, signal),
    ])
      .then(([attached, upcoming, past, hotelsUpcoming, hotelsPast]) => {
        const next = attachableBookings(
          [...upcoming.items, ...past.items],
          [...hotelsUpcoming.items, ...hotelsPast.items],
          attached.items,
        );
        setItems(attached.items);
        setOptions(next);
        setChoice((c) => (next.some((o) => optionValue(o) === c) ? c : ""));
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (signal.aborted) return;
        setError(err instanceof ApiError ? err.message : "Attached bookings could not be loaded.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [itineraryId, revision]);

  async function attach(e: React.FormEvent) {
    e.preventDefault();
    const picked = parseOptionValue(choice);
    if (!picked || attaching) return;
    setAttaching(true);
    setError("");
    setNotice("");
    try {
      await itineraryBookingsApi.attach(itineraryId, picked.type, picked.bookingId);
      setNotice("Booking attached.");
      setChoice("");
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The booking could not be attached.");
    } finally {
      setAttaching(false);
    }
  }

  async function confirmDetach() {
    if (!detaching) return;
    setDetachBusy(true);
    setDetachError("");
    try {
      await itineraryBookingsApi.detach(itineraryId, detaching.id);
      setDetaching(null);
      setNotice("Booking detached. The booking itself is unchanged.");
      reload();
    } catch (err) {
      setDetachError(err instanceof ApiError ? err.message : "The booking could not be detached.");
    } finally {
      setDetachBusy(false);
    }
  }

  return (
    <section className="card itinerary-bookings" aria-labelledby="itinerary-bookings-title">
      <h2 id="itinerary-bookings-title">Attached bookings</h2>
      <p className="muted-copy">
        Keep your confirmed flights and hotel stays with this trip. Only you can see them, even when
        the itinerary is public. They are included in the PDF export.
      </p>
      <Notice>{notice}</Notice>
      <Notice error>{error}</Notice>

      {loading ? (
        <Skeleton />
      ) : (
        <>
          {!items?.length ? (
            <EmptyState>No bookings attached yet.</EmptyState>
          ) : (
            <ul className="attached-bookings">
              {items.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>
                      {item.type === "FLIGHT" ? "Flight" : "Hotel"}
                      {item.reference ? ` · ${item.reference}` : ""}
                    </strong>
                    <p>{item.description ?? "This booking is no longer available."}</p>
                    {item.start && (
                      <p className="muted-copy">
                        {item.type === "FLIGHT"
                          ? `${formatDateTime(item.start)}${item.end ? ` to ${formatDateTime(item.end)}` : ""}`
                          : `${item.start}${item.end ? ` to ${item.end}` : ""}`}
                      </p>
                    )}
                  </div>
                  <div className="attached-booking-actions">
                    <Badge>{item.status.replace(/_/g, " ")}</Badge>
                    {item.status !== "UNAVAILABLE" && (
                      <Link
                        className="button button-light button-small"
                        href={`/bookings/${item.type === "FLIGHT" ? "flight" : "hotel"}/${item.bookingId}`}
                      >
                        View
                      </Link>
                    )}
                    <button
                      type="button"
                      className="button button-small danger-button"
                      onClick={() => {
                        setDetachError("");
                        setDetaching(item);
                      }}
                    >
                      Detach
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {options.length ? (
            <form className="attach-booking-form" onSubmit={(e) => void attach(e)}>
              <Select
                label="Attach a confirmed booking"
                name="attachBooking"
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option value="">Choose a booking…</option>
                {options.map((o) => (
                  <option key={optionValue(o)} value={optionValue(o)}>
                    {o.type === "FLIGHT" ? "Flight" : "Hotel"}: {o.label}
                  </option>
                ))}
              </Select>
              <Button type="submit" disabled={!choice || attaching}>
                {attaching ? "Attaching…" : "Attach"}
              </Button>
            </form>
          ) : (
            <p className="muted-copy">
              No other confirmed bookings to attach. <Link href="/bookings">See your bookings</Link>.
            </p>
          )}
        </>
      )}

      {detaching && (
        <ConfirmDialog
          title="Detach this booking?"
          busy={detachBusy}
          error={detachError}
          onCancel={() => setDetaching(null)}
          onConfirm={() => void confirmDetach()}
        >
          <p>
            {detaching.reference ?? "This booking"} will no longer be listed with this itinerary. The
            booking itself is not cancelled.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
