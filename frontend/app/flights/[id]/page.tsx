import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FlightActions } from "@/components/flights/flight-actions";
import { Breadcrumbs, EmptyState, Table } from "@/components/ui";
import { formatCabinLabel, formatMoney } from "@/lib/bookings";
import {
  dayOffset,
  describeRefundTiers,
  formatDuration,
  formatLocalTime,
  type FlightDetails,
  type RefundTier,
} from "@/lib/flights";
import { getFlightDetails, OBJECT_ID, PublicApiError } from "@/lib/public-server";

// Dynamic server rendering: seats remaining and flight status change with
// every booking, so the flight is fetched fresh on each request. Only the
// search-aware action bar (back to results, book) runs in the browser.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

async function load(params: Props["params"]) {
  const { id } = await params;
  if (!OBJECT_ID.test(id)) notFound();
  try {
    return await getFlightDetails(id);
  } catch (e) {
    if (e instanceof PublicApiError && e.status === 404) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props) {
  const flight = await load(params);
  const from = flight.departure.city ? cityLabel(flight.departure.city) : flight.departureAirport;
  const to = flight.arrival.city ? cityLabel(flight.arrival.city) : flight.arrivalAirport;
  const title = `${from} to ${to} · ${flight.flightNumber}`;
  const description = `${flight.airline?.name ?? "Flight"} ${flight.flightNumber} from ${flight.departureAirport} to ${flight.arrivalAirport} on ${flight.departureDate}: ${formatDuration(flight.durationMinutes)} non-stop. Cabins, seats left, baggage and cancellation rules.`;
  return { title, description, openGraph: { title, description } };
}

export default async function FlightDetailsPage({ params }: Props) {
  const flight = await load(params);
  return (
    <div className="dusk-theme flights-page">
      <div className="container page-space">
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Flights", href: "/flights" },
            { label: flight.flightNumber },
          ]}
        />

            <span className="section-kicker">FLIGHT DETAILS</span>
            <div className="page-header-row">
              <div>
                <h1>
                  {flight.departure.city ? cityLabel(flight.departure.city) : flight.departureAirport} →{" "}
                  {flight.arrival.city ? cityLabel(flight.arrival.city) : flight.arrivalAirport}
                </h1>
                <p className="flights-lede">
                  {flight.airline?.name ?? "Airline"}
                  {flight.airline?.code ? ` (${flight.airline.code})` : ""} · {flight.flightNumber} ·{" "}
                  {formatDuration(flight.durationMinutes)} non-stop
                </p>
              </div>
              <Suspense fallback={<div className="actions" />}>
                <FlightActions flight={flight} />
              </Suspense>
            </div>

            <section className="card-panel flight-schedule" aria-labelledby="schedule-heading">
              <h2 id="schedule-heading">Schedule</h2>
              <div className="flight-schedule-grid">
                <Endpoint label="Departs" endpoint={flight.departure} iso={flight.departureTimeUtc} />
                <div className="flight-card-line" aria-hidden="true">
                  <span>{formatDuration(flight.durationMinutes)}</span>
                  <span className="flight-card-track" />
                  <span>Non-stop</span>
                </div>
                <Endpoint
                  label="Arrives"
                  endpoint={flight.arrival}
                  iso={flight.arrivalTimeUtc}
                  offset={dayOffset(
                    flight.departureTimeUtc,
                    flight.departure.timeZone ?? "UTC",
                    flight.arrivalTimeUtc,
                    flight.arrival.timeZone ?? "UTC",
                  )}
                />
              </div>
              <p className="field-hint">Times are local to each airport (GEN-06).</p>
            </section>

            <section className="card-panel" aria-labelledby="cabins-heading">
              <h2 id="cabins-heading">Cabins, seats and baggage allowance</h2>
              {flight.cabinDetails.length ? (
                <Table caption="Cabin classes on this flight">
                  <thead>
                    <tr>
                      <th scope="col">Cabin</th>
                      <th scope="col">Price per seat</th>
                      <th scope="col">Seats remaining</th>
                      <th scope="col">Free bags</th>
                      <th scope="col">Max weight per bag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {flight.cabinDetails.map((cabin) => (
                      <tr key={cabin.cabinClass}>
                        <th scope="row">{formatCabinLabel(cabin.cabinClass)}</th>
                        <td>{formatMoney(cabin.price)}</td>
                        <td>{cabin.seatsRemaining}</td>
                        <td>{cabin.freeBags ?? "Not specified"}</td>
                        <td>{cabin.maxBagWeightKg ? `${cabin.maxBagWeightKg} kg` : "Not specified"}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <EmptyState>No cabins are on sale for this flight.</EmptyState>
              )}
            </section>

            <div className="flight-policy-grid">
              <section className="card-panel" aria-labelledby="baggage-heading">
                <h2 id="baggage-heading">Baggage rules</h2>
                {flight.airline?.baggagePolicy ? (
                  <ul className="flight-policy-list">
                    <li>
                      Extra bags: <strong>{formatMoney(flight.airline.baggagePolicy.extraBagPrice)}</strong> per bag, per flight.
                    </li>
                    <li>
                      Up to <strong>{flight.airline.baggagePolicy.maxExtraBagsPerPassenger}</strong> extra bag
                      {flight.airline.baggagePolicy.maxExtraBagsPerPassenger === 1 ? "" : "s"} per passenger.
                    </li>
                    <li>Each extra bag has the same weight limit as the free allowance of your cabin.</li>
                  </ul>
                ) : (
                  <p>This airline does not sell extra bags online. The free allowance above applies.</p>
                )}
              </section>

              <section className="card-panel" aria-labelledby="cancel-heading">
                <h2 id="cancel-heading">Cancellation policy</h2>
                <CancellationTiers flight={flight} />
              </section>
            </div>
      </div>
    </div>
  );
}

function CancellationTiers({ flight }: { flight: FlightDetails }) {
  // The airline's day-based tiers win; older flights still carry their own hour-based tiers.
  const tiers: RefundTier[] = flight.airline?.cancellationTiers?.length
    ? flight.airline.cancellationTiers
    : flight.cancellationTiers ?? [];
  if (!tiers.length) return <p>This flight&apos;s fares are non-refundable.</p>;
  return (
    <ul className="flight-policy-list">
      {describeRefundTiers(tiers).map((tier) => (
        <li key={tier.label}>
          Cancel {tier.label.charAt(0).toLowerCase() + tier.label.slice(1)}: <strong>{tier.refundPercentage}% refund</strong>
        </li>
      ))}
    </ul>
  );
}

function Endpoint({
  label,
  endpoint,
  iso,
  offset = 0,
}: {
  label: string;
  endpoint: FlightDetails["departure"];
  iso: string;
  offset?: number;
}) {
  return (
    <div className="flight-endpoint">
      <span className="section-kicker">{label}</span>
      <strong>
        {endpoint.localTime ? formatLocalTime(iso, endpoint.timeZone) : formatLocalTime(iso)}
        {offset > 0 && <sup className="flight-day-offset">+{offset}</sup>}
      </strong>
      <span>
        {endpoint.airport}
        {endpoint.name ? ` · ${endpoint.name}` : ""}
      </span>
      {endpoint.timeZone && <span className="field-hint">{endpoint.timeZone}</span>}
    </div>
  );
}

function cityLabel(city: string) {
  return city.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

