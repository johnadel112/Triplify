"use client";

import { FareLines } from "@/components/flights/fare-lines";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { HoldCountdown } from "@/components/booking-status-badge";
import { FormField } from "@/components/form-field";
import { SeatPicker } from "@/components/seats/seat-picker";
import { StatusPanel } from "@/components/status-panel";
import { Breadcrumbs, Notice, Select, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatCabinLabel, formatMoney, getFlightBookingId, legFareLines, type FlightBooking } from "@/lib/bookings";
import {
  criteriaToQuery,
  describeRefundTiers,
  emptyPassenger,
  estimateTotal,
  flightsApi,
  formatDuration,
  formatLocalTime,
  parseCriteria,
  passengerList,
  validatePassengers,
  type BookingSeatMap,
  type FlightDetails,
  type PassengerInput,
} from "@/lib/flights";
import { airportPoint } from "@/lib/seats/airports";
import { seatMapFromBackend } from "@/lib/seats/from-backend";
import type { RouteInfo } from "@/lib/seats/types";

export const dynamic = "force-dynamic";

type Step = "passengers" | "review" | "seats";
const TYPE_LABEL = { adult: "Adult", child: "Child", infant: "Infant" } as const;

function BookFlightContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const queryKey = params.toString();
  const { user, loading: authLoading } = useAuth();
  const criteria = useMemo(() => parseCriteria(new URLSearchParams(queryKey)), [queryKey]);
  const outId = params.get("out") ?? "";
  const retId = params.get("ret") ?? "";
  const legIds = useMemo(() => [outId, retId].filter(Boolean), [outId, retId]);

  // ACC-10: a guest is sent to sign in and comes back to this exact selection.
  useEffect(() => {
    if (!authLoading && !user) router.replace(`/login?next=${encodeURIComponent(`${pathname}?${queryKey}`)}`);
  }, [authLoading, user, router, pathname, queryKey]);

  const [flights, setFlights] = useState<{ key: string; list?: FlightDetails[]; error?: string }>({ key: "" });
  useEffect(() => {
    if (!legIds.length) return;
    const controller = new AbortController();
    Promise.all(legIds.map((id) => flightsApi.details(id, controller.signal))).then(
      (list) => {
        if (!controller.signal.aborted) setFlights({ key: queryKey, list });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setFlights({
            key: queryKey,
            error: error instanceof ApiError && error.status === 404 ? "One of the selected flights is no longer available." : "Could not load the selected flights.",
          });
      },
    );
    return () => controller.abort();
  }, [legIds, queryKey]);

  const legs = flights.key === queryKey ? flights.list : undefined;
  const backToResults = `/flights?${criteriaToQuery(criteria)}`;

  if (!legIds.length)
    return (
      <Shell back={backToResults}>
        <Notice error>No flight was selected. Search for flights and choose one to book.</Notice>
        <Link className="button" href="/flights">
          Search flights
        </Link>
      </Shell>
    );
  if (authLoading || !user) return <StatusPanel tone="loading" title="Checking your session" message="One moment…" />;
  if (user.role !== "USER")
    return (
      <Shell back={backToResults}>
        <Notice error>Flights are booked from a traveler account. Sign in as a traveler to continue.</Notice>
      </Shell>
    );
  if (flights.key === queryKey && flights.error)
    return (
      <Shell back={backToResults}>
        <Notice error>{flights.error}</Notice>
        <Link className="button" href={backToResults}>
          Back to results
        </Link>
      </Shell>
    );
  if (!legs) return <Shell back={backToResults}><Skeleton /></Shell>;

  return (
    <Shell back={backToResults}>
      <BookingWizard key={queryKey} legs={legs} criteria={criteria} />
    </Shell>
  );
}

function Shell({ back, children }: { back: string; children: React.ReactNode }) {
  return (
    <div className="dusk-theme flights-page">
      <div className="container page-space">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Flights", href: back }, { label: "Book" }]} />
        <span className="section-kicker">BOOK YOUR FLIGHT</span>
        {children}
      </div>
    </div>
  );
}

function BookingWizard({ legs, criteria }: { legs: FlightDetails[]; criteria: ReturnType<typeof parseCriteria> }) {
  const router = useRouter();
  const cabin = criteria.cabinClass;
  const airline = legs[0].airline;
  const bagRule = airline?.baggagePolicy ?? null;
  const [step, setStep] = useState<Step>("passengers");
  const [passengers, setPassengers] = useState<PassengerInput[]>(() => passengerList(criteria).map(emptyPassenger));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [booking, setBooking] = useState<FlightBooking | null>(null);
  const [expired, setExpired] = useState(false);

  const cabinPrices = legs.map((leg) => leg.cabinDetails.find((c) => c.cabinClass === cabin));
  const unavailable = cabinPrices.some((c) => !c);
  const estimate = estimateTotal(
    cabinPrices.map((c) => ({ price: c?.price ?? 0 })),
    passengers,
    bagRule?.extraBagPrice ?? null,
  );

  function update(index: number, change: Partial<PassengerInput>) {
    setPassengers((list) => list.map((p, i) => (i === index ? { ...p, ...change } : p)));
    // A corrected field drops its old error message straight away.
    setErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(change)) delete next[`${index}.${field}`];
      return next;
    });
  }

  async function review(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validatePassengers(passengers, new Date(legs[0].departureTimeUtc), bagRule ? bagRule.maxExtraBagsPerPassenger : null);
    setErrors(found);
    if (Object.keys(found).length) {
      setError("Please correct the highlighted passenger details.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const draft = await flightsApi.createBooking(legs.map((l) => ({ flightId: l._id, cabinClass: cabin })), passengers);
      setBooking(draft);
      setStep("review");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not prepare the booking. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function hold() {
    if (!booking) return;
    setBusy(true);
    setError("");
    try {
      const held = await flightsApi.hold(getFlightBookingId(booking));
      setBooking(held);
      setStep("seats");
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 409
          ? "Those seats were just taken or the booking changed. Go back to the results and choose again."
          : cause instanceof ApiError
            ? cause.message
            : "Could not hold the seats. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const goToPayment = useCallback(() => {
    if (booking) router.push(`/checkout?type=FLIGHT&bookingId=${encodeURIComponent(getFlightBookingId(booking))}`);
  }, [booking, router]);

  const steps: { id: Step; label: string }[] = [
    { id: "passengers", label: "Passengers & baggage" },
    { id: "review", label: "Review" },
    { id: "seats", label: "Seats" },
  ];

  return (
    <>
      <h1>
        {legs[0].departureAirport} → {legs[0].arrivalAirport}
        {legs[1] ? ` → ${legs[1].arrivalAirport}` : ""}
      </h1>
      <ol className="booking-steps" aria-label="Booking steps">
        {steps.map((s, i) => (
          <li key={s.id} aria-current={step === s.id ? "step" : undefined} className={step === s.id ? "is-current" : ""}>
            <span aria-hidden="true">{i + 1}</span> {s.label}
          </li>
        ))}
        <li>
          <span aria-hidden="true">4</span> Payment
        </li>
      </ol>

      <div className="flight-book-layout">
        <div className="flight-book-main">
          <Notice error>{error}</Notice>

          {step === "passengers" && (
            <form onSubmit={review} noValidate aria-label="Passenger details">
              {unavailable && <Notice error>{formatCabinLabel(cabin)} is not sold on one of these flights. Go back and choose another cabin.</Notice>}
              {passengers.map((p, i) => (
                <fieldset className="card-panel passenger-card" key={i}>
                  <legend>
                    Passenger {i + 1} · {TYPE_LABEL[p.type]}
                    {p.type === "infant" ? " (travels on an adult's lap)" : ""}
                  </legend>
                  <div className="passenger-grid">
                    <FormField label="First name" autoComplete="given-name" value={p.firstName} onChange={(e) => update(i, { firstName: e.target.value })} error={errors[`${i}.firstName`]} required />
                    <FormField label="Last name" autoComplete="family-name" value={p.lastName} onChange={(e) => update(i, { lastName: e.target.value })} error={errors[`${i}.lastName`]} required />
                    <FormField label="Date of birth" type="date" max={new Date().toISOString().slice(0, 10)} value={p.dateOfBirth} onChange={(e) => update(i, { dateOfBirth: e.target.value })} error={errors[`${i}.dateOfBirth`]} required />
                    <FormField label="Passport or ID number" autoComplete="off" value={p.passportNumber} onChange={(e) => update(i, { passportNumber: e.target.value })} error={errors[`${i}.passportNumber`]} hint="As printed on the travel document" required />
                    {p.type !== "infant" && (
                      bagRule ? (
                        <div>
                          <Select label={`Extra bags (${formatMoney(bagRule.extraBagPrice)} each, per flight)`} value={p.extraBags} onChange={(e) => update(i, { extraBags: Number(e.target.value) })}>
                            {Array.from({ length: bagRule.maxExtraBagsPerPassenger + 1 }, (_, n) => (
                              <option key={n} value={n}>
                                {n === 0 ? "No extra bags" : `${n} extra bag${n === 1 ? "" : "s"}`}
                              </option>
                            ))}
                          </Select>
                          {errors[`${i}.extraBags`] && <span role="alert" className="field-error">{errors[`${i}.extraBags`]}</span>}
                        </div>
                      ) : (
                        <p className="field-hint">This airline does not sell extra bags online.</p>
                      )
                    )}
                  </div>
                </fieldset>
              ))}
              <div className="actions">
                <button type="submit" className="button" disabled={busy || unavailable}>
                  {busy ? "Preparing summary…" : "Review booking"}
                </button>
              </div>
            </form>
          )}

          {step === "review" && booking && (
            <section className="card-panel" aria-labelledby="summary-heading">
              <h2 id="summary-heading">Booking summary</h2>
              <p className="field-hint">Prices below come from the airline and are what you will pay. Seats are not held until you continue.</p>
              <BookingSummary booking={booking} legs={legs} />
              <div className="actions">
                <button type="button" onClick={() => setStep("passengers")} disabled={busy}>
                  Edit passengers
                </button>
                <button type="button" className="button" onClick={hold} disabled={busy}>
                  {busy ? "Holding seats…" : "Hold seats for 10 minutes"}
                </button>
              </div>
            </section>
          )}

          {step === "seats" && booking && (
            <section aria-labelledby="seats-heading">
              <HoldCountdown holdExpiresAt={booking.holdExpiresAt} onExpire={() => setExpired(true)} />
              {expired ? (
                <>
                  <Notice error>The 10-minute hold has expired and the seats were released.</Notice>
                  <Link href="/flights" className="button">
                    Start a new search
                  </Link>
                </>
              ) : (
                <>
                  <h2 id="seats-heading">Choose your seats (optional)</h2>
                  <SeatStep booking={booking} legs={legs} onDone={goToPayment} />
                </>
              )}
            </section>
          )}
        </div>

        <aside className="card-panel flight-book-aside" aria-label="Price">
          <h2>Your trip</h2>
          {legs.map((leg, i) => (
            <div key={leg._id} className="aside-leg">
              <strong>
                {i === 0 ? "Outbound" : "Return"} · {leg.flightNumber}
              </strong>
              <span>
                {leg.departureAirport} {formatLocalTime(leg.departureTimeUtc, leg.departure.timeZone)} → {leg.arrivalAirport}{" "}
                {formatLocalTime(leg.arrivalTimeUtc, leg.arrival.timeZone)}
              </span>
              <span>
                {formatDuration(leg.durationMinutes)} · {formatCabinLabel(cabin)}
              </span>
            </div>
          ))}
          {estimate.perLeg.map((leg, i) => (
            <FareLines
              key={i}
              caption={`${i === 0 ? "Outbound" : "Return"} fares`}
              lines={leg.lines}
            />
          ))}
          <dl className="aside-prices">
            <div>
              <dt>Fares ({estimate.seated} seat{estimate.seated === 1 ? "" : "s"} × {legs.length} flight{legs.length === 1 ? "" : "s"})</dt>
              <dd>{formatMoney(estimate.perLeg.reduce((s, l) => s + l.fare, 0))}</dd>
            </div>
            <div>
              <dt>Extra bags ({estimate.bags})</dt>
              <dd>{formatMoney(estimate.perLeg.reduce((s, l) => s + l.baggage, 0))}</dd>
            </div>
            <div className="aside-total">
              <dt>{booking ? "Total" : "Estimated total"}</dt>
              <dd>{formatMoney(booking?.totalPrice ?? estimate.total)}</dd>
            </div>
          </dl>
          {criteria.infants > 0 && (
            <p className="field-hint">Infants (under 2) sit on an adult&apos;s lap and pay 10% of the fare.</p>
          )}
        </aside>
      </div>
    </>
  );
}

/** FLT-21: flight, passengers, baggage and total, as priced by the server. */
function BookingSummary({ booking, legs }: { booking: FlightBooking; legs: FlightDetails[] }) {
  const tz = (i: number, end: "departure" | "arrival") => legs[i]?.[end].timeZone;
  return (
    <div className="booking-summary">
      <h3>Flights</h3>
      <ul>
        {booking.legs.map((leg, i) => {
          const allowance = booking.baggagePolicy?.legs.find((l) => l.flightId === leg.flightId);
          return (
            <li key={leg.flightId}>
              <strong>
                {leg.flightNumber} · {leg.departureAirport} → {leg.arrivalAirport}
              </strong>{" "}
              {formatLocalTime(leg.departureTime, tz(i, "departure"))} → {formatLocalTime(leg.arrivalTime, tz(i, "arrival"))} ·{" "}
              {formatCabinLabel(leg.cabinClass)}
              {allowance?.freeBags !== undefined && ` · ${allowance.freeBags} free bag${allowance.freeBags === 1 ? "" : "s"}${allowance.maxBagWeightKg ? ` up to ${allowance.maxBagWeightKg} kg` : ""}`}
              {leg.baggageCost > 0 && ` · extra bags ${formatMoney(leg.baggageCost)}`}
              <FareLines lines={legFareLines(booking, leg)} currency={booking.currency} />
            </li>
          );
        })}
      </ul>
      <h3>Passengers</h3>
      <ul>
        {booking.passengers.map((p, i) => (
          <li key={i}>
            {p.firstName} {p.lastName} · {TYPE_LABEL[p.type]}
            {p.extraBags ? ` · ${p.extraBags} extra bag${p.extraBags === 1 ? "" : "s"}` : ""}
          </li>
        ))}
      </ul>
      {booking.cancellationPolicy.length > 0 && (
        <>
          <h3>Cancellation policy</h3>
          <ul>
            {describeRefundTiers(booking.cancellationPolicy).map((tier) => (
              <li key={tier.label}>
                {tier.label}: {tier.refundPercentage}% refund
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="summary-total">
        Total <strong>{formatMoney(booking.totalPrice, booking.currency)}</strong> · reference {booking.reference}
      </p>
    </div>
  );
}

/** FLT-28 bonus with the real seat map: one seat per seated passenger on each flight. */
function SeatStep({ booking, legs, onDone }: { booking: FlightBooking; legs: FlightDetails[]; onDone(): void }) {
  const bookingId = getFlightBookingId(booking);
  const [maps, setMaps] = useState<{ id: string; list?: BookingSeatMap[]; error?: string }>({ id: "" });
  const [choice, setChoice] = useState<Record<number, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(booking.legs.map((_, i) => flightsApi.seatMap(bookingId, i, controller.signal))).then(
      (list) => {
        if (controller.signal.aborted) return;
        setMaps({ id: bookingId, list });
        setChoice(Object.fromEntries(list.map((m) => [m.legIndex, m.seats.filter((s) => s.selected).map((s) => s.seat)])));
      },
      () => {
        if (!controller.signal.aborted) setMaps({ id: bookingId, error: "Seat maps are unavailable right now." });
      },
    );
    return () => controller.abort();
  }, [booking.legs, bookingId]);

  if (maps.id !== bookingId) return <Skeleton />;
  const withSeats = (maps.list ?? []).filter((m) => m.seats.length > 0);

  async function saveAndPay() {
    setSaving(true);
    setError("");
    try {
      for (const map of withSeats) {
        const seats = choice[map.legIndex] ?? [];
        if (seats.length === booking.seatCount) await flightsApi.selectSeats(bookingId, map.legIndex, seats);
      }
      onDone();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save your seats.");
      setSaving(false);
    }
  }

  const incomplete = withSeats.some((m) => {
    const n = (choice[m.legIndex] ?? []).length;
    return n > 0 && n !== booking.seatCount;
  });

  return (
    <>
      {maps.error && <Notice error>{maps.error}</Notice>}
      {!withSeats.length ? (
        <p>This airline has not published a seat map for these flights, so seats are assigned at check-in.</p>
      ) : (
        withSeats.map((map) => {
          const leg = legs[map.legIndex];
          const from = airportPoint(leg.departureAirport);
          const to = airportPoint(leg.arrivalAirport);
          const route: RouteInfo | null =
            from && to ? { origin: from, destination: to, departureUtc: leg.departureTimeUtc, durationMinutes: leg.durationMinutes } : null;
          const seatMap = seatMapFromBackend(map, leg._id);
          return (
            <div className="card-panel" key={map.legIndex}>
              <h3>
                {map.legIndex === 0 ? "Outbound" : "Return"} · {leg.flightNumber} · {formatCabinLabel(map.cabinClass)}
              </h3>
              <SeatPicker
                map={seatMap}
                route={route}
                required={booking.seatCount}
                selected={choice[map.legIndex] ?? []}
                onChange={(seats) => setChoice((c) => ({ ...c, [map.legIndex]: seats }))}
                disabled={saving}
                caption={`Seats on flight ${leg.flightNumber}`}
              />
            </div>
          );
        })
      )}
      <Notice error>{error}</Notice>
      {incomplete && <p className="field-hint">Choose one seat for each seated passenger, or clear your choice to skip.</p>}
      <div className="actions">
        <button type="button" className="button" onClick={saveAndPay} disabled={saving || incomplete}>
          {saving
            ? withSeats.length
              ? "Saving seats…"
              : "Opening payment…"
            : withSeats.length
              ? "Save seats and continue to payment"
              : "Continue to payment"}
        </button>
      </div>
    </>
  );
}

export default function BookFlightPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <BookFlightContent />
    </Suspense>
  );
}
