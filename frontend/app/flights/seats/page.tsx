"use client";

import { useState } from "react";
import Link from "next/link";
import { SeatPicker } from "@/components/seats/seat-picker";
import { Breadcrumbs } from "@/components/ui";
import { formatDuration } from "@/lib/flights";
import { MOCK_FLIGHTS, mockSeatMap } from "@/lib/seats/mock-flights";

/**
 * FLT-28 bonus MVP: the seat picker with sample data for two flights. Real bookings use the
 * same picker with the airline's own seat map after the seats are held (see /flights/book).
 */
export default function SeatPreviewPage() {
  const [ref, setRef] = useState(MOCK_FLIGHTS[0].ref);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const flight = MOCK_FLIGHTS.find((f) => f.ref === ref) ?? MOCK_FLIGHTS[0];
  const map = mockSeatMap(flight.ref);
  const chosen = selected[flight.ref] ?? [];
  const seat = map.seats.find((s) => s.id === chosen[0]);
  const departure = new Date(flight.departureUtc);

  return (
    <div className="dusk-theme flights-page">
      <div className="container page-space">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Flights", href: "/flights" }, { label: "Seat preview" }]} />
        <span className="section-kicker">SEAT PREVIEW · SAMPLE DATA</span>
        <h1>Pick a seat with a view</h1>
        <p className="flights-lede">
          Choose a seat on the map, see which side gets the sunset, and preview the view from the window. This demo uses sample flights;
          seats chosen here are not saved.
        </p>

        <div className="seat-flight-tabs" role="radiogroup" aria-label="Sample flight">
          {MOCK_FLIGHTS.map((f) => (
            <label key={f.ref} className={`seat-flight-tab card-panel${f.ref === ref ? " is-selected" : ""}`}>
              <input type="radio" name="sample-flight" value={f.ref} checked={f.ref === ref} onChange={() => setRef(f.ref)} />
              <strong>
                {f.origin.code} → {f.destination.code}
              </strong>
              <span>
                {f.flightNumber} · {f.aircraft} · {formatDuration(f.durationMinutes)}
              </span>
              <span className="field-hint">
                {new Date(f.departureUtc).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC
              </span>
            </label>
          ))}
        </div>

        <div className="card-panel">
          <h2>
            {flight.origin.name} → {flight.destination.name}
          </h2>
          <p className="field-hint">
            Departs {departure.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC ·{" "}
            {flight.airline}
          </p>
          <SeatPicker
            key={flight.ref}
            map={map}
            route={flight}
            required={1}
            selected={chosen}
            onChange={(seats) => setSelected((s) => ({ ...s, [flight.ref]: seats }))}
            caption={`Seat map for ${flight.flightNumber}`}
          />
          {seat && (
            <p className="seat-picked" role="status">
              Seat {seat.id} selected
              {seat.price !== null ? ` · ${new Intl.NumberFormat("en", { style: "currency", currency: seat.currency }).format(seat.price)}` : ""}.{" "}
              <Link href="/flights" className="text-link">
                Search real flights
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
