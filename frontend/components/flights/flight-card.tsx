"use client";

import Link from "next/link";
import { formatMoney } from "@/lib/bookings";
import {
  dayOffset,
  durationMinutes,
  formatDuration,
  formatLocalTime,
  type Airport,
  type CabinClass,
  type FlightSummary,
} from "@/lib/flights";

/** One search result: airline, local times, duration, cabin price and total for the party (FLT-11). */
export function FlightCard({
  flight,
  cabinClass,
  seated,
  airports,
  airlineName,
  selected,
  detailsHref,
  onSelect,
  selectLabel,
}: {
  flight: FlightSummary;
  cabinClass: CabinClass;
  seated: number;
  airports: Map<string, Airport>;
  airlineName?: string;
  selected: boolean;
  detailsHref: string;
  onSelect(): void;
  selectLabel: string;
}) {
  const dep = airports.get(flight.departureAirport);
  const arr = airports.get(flight.arrivalAirport);
  const cabin = flight.cabins[cabinClass];
  const offset = dayOffset(
    flight.departureTimeUtc,
    dep?.timeZone ?? "UTC",
    flight.arrivalTimeUtc,
    arr?.timeZone ?? "UTC",
  );
  const minutes = durationMinutes(flight);
  return (
    <article className={`flight-card card-panel${selected ? " is-selected" : ""}`} aria-label={`Flight ${flight.flightNumber}`}>
      <div className="flight-card-airline">
        <strong>{airlineName ?? "Airline"}</strong>
        <span>{flight.flightNumber}</span>
      </div>
      <div className="flight-card-times">
        <div>
          <time dateTime={flight.departureTimeUtc}>{formatLocalTime(flight.departureTimeUtc, dep?.timeZone)}</time>
          <span className="flight-code">{flight.departureAirport}</span>
        </div>
        <div className="flight-card-line" aria-label={`Duration ${formatDuration(minutes)}, non-stop`}>
          <span>{formatDuration(minutes)}</span>
          <span className="flight-card-track" aria-hidden="true" />
          <span>Non-stop</span>
        </div>
        <div>
          <time dateTime={flight.arrivalTimeUtc}>
            {formatLocalTime(flight.arrivalTimeUtc, arr?.timeZone)}
            {offset > 0 && <sup className="flight-day-offset" aria-label={`arrives ${offset} day later`}>+{offset}</sup>}
          </time>
          <span className="flight-code">{flight.arrivalAirport}</span>
        </div>
      </div>
      <div className="flight-card-bags">
        {cabin?.freeBags !== undefined ? (
          <span>
            {cabin.freeBags} free bag{cabin.freeBags === 1 ? "" : "s"}
            {cabin.maxBagWeightKg ? ` · up to ${cabin.maxBagWeightKg} kg` : ""}
          </span>
        ) : (
          <span>Baggage allowance on request</span>
        )}
        <span>{cabin ? `${cabin.seatCount} seats left` : ""}</span>
      </div>
      <div className="flight-card-price">
        {cabin ? (
          <>
            <strong>{formatMoney(cabin.price)}</strong>
            <span>per seat · {formatMoney(cabin.price * seated)} for {seated} seat{seated === 1 ? "" : "s"}</span>
          </>
        ) : (
          <span>Cabin unavailable</span>
        )}
        <div className="flight-card-actions">
          <Link href={detailsHref} className="text-link">
            Details
          </Link>
          <button
            type="button"
            className={selected ? "button" : "button button-light"}
            aria-pressed={selected}
            onClick={onSelect}
            disabled={!cabin}
          >
            {selected ? "Selected" : selectLabel}
          </button>
        </div>
      </div>
    </article>
  );
}
