/**
 * ITN-27: owners attach their confirmed bookings to a private itinerary.
 * ITN-28: owners download the itinerary as a PDF.
 * Attachments are owner-only and never shown on public itinerary pages.
 */
import { apiBlob, apiRequest, jsonBody } from "./api";
import type { FlightBooking, HotelBooking } from "./bookings";

export type AttachmentType = "FLIGHT" | "HOTEL";

export interface BookingAttachment {
  id: string;
  type: AttachmentType;
  bookingId: string;
  status: string;
  reference: string | null;
  description: string | null;
  start: string | null;
  end: string | null;
}

export interface AttachableBooking {
  type: AttachmentType;
  bookingId: string;
  label: string;
  start: string;
}

/** Confirmed bookings not yet attached, soonest first. */
export function attachableBookings(
  flights: FlightBooking[],
  hotels: HotelBooking[],
  attached: BookingAttachment[],
): AttachableBooking[] {
  const taken = new Set(attached.map((a) => `${a.type}:${a.bookingId}`));
  const options: AttachableBooking[] = [
    ...flights
      .filter((b) => b.status === "CONFIRMED")
      .map((b) => ({
        type: "FLIGHT" as const,
        bookingId: b.id ?? b._id,
        label: `${b.reference} · ${b.legs
          .map((l) => `${l.flightNumber} ${l.departureAirport}–${l.arrivalAirport}`)
          .join(", ")}`,
        start: b.firstDeparture ?? b.legs[0]?.departureTime ?? "",
      })),
    ...hotels
      .filter((b) => b.status === "CONFIRMED")
      .map((b) => ({
        type: "HOTEL" as const,
        bookingId: b.id,
        label: `${b.reference ?? "Hotel stay"} · ${b.hotel.name} (${b.checkInDate} to ${b.checkOutDate})`,
        start: b.checkInDate,
      })),
  ];
  const unique = new Map<string, AttachableBooking>();
  for (const option of options) {
    const key = `${option.type}:${option.bookingId}`;
    if (!taken.has(key) && !unique.has(key)) unique.set(key, option);
  }
  return [...unique.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/** "FLIGHT:abc" ⇄ {type, bookingId}, for a single select value. */
export const optionValue = (o: { type: AttachmentType; bookingId: string }) => `${o.type}:${o.bookingId}`;
export function parseOptionValue(value: string): { type: AttachmentType; bookingId: string } | null {
  const [type, bookingId] = value.split(":");
  return (type === "FLIGHT" || type === "HOTEL") && bookingId ? { type, bookingId } : null;
}

export function pdfFileName(itineraryId: string) {
  return `itinerary-${itineraryId}.pdf`;
}

/** Saves a Blob through a temporary object URL; returns once the download has started. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const base = (id: string) => `/itineraries/${encodeURIComponent(id)}`;

export const itineraryBookingsApi = {
  list: (itineraryId: string, signal?: AbortSignal) =>
    apiRequest<{ items: BookingAttachment[] }>(`${base(itineraryId)}/bookings`, { signal }),
  attach: (itineraryId: string, type: AttachmentType, bookingId: string) =>
    apiRequest<{ success: boolean }>(`${base(itineraryId)}/bookings`, {
      method: "POST",
      ...jsonBody({ type, bookingId }),
    }),
  detach: (itineraryId: string, attachmentId: string) =>
    apiRequest<{ success: boolean }>(
      `${base(itineraryId)}/bookings/${encodeURIComponent(attachmentId)}`,
      { method: "DELETE" },
    ),
  pdf: (itineraryId: string) => apiBlob(`${base(itineraryId)}/export.pdf`),
};
