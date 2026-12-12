"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FlightCard } from "@/components/flights/flight-card";
import { FlightSearchForm } from "@/components/flights/flight-search-form";
import { FormField } from "@/components/form-field";
import { Breadcrumbs, EmptyState, Notice, Pagination, Select, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { PLATFORM_CURRENCY, formatCabinLabel, formatMoney } from "@/lib/bookings";
import {
  criteriaToQuery,
  flightsApi,
  parseCriteria,
  validateCriteria,
  type Airport,
  type FlightSearchCriteria,
  type FlightSearchResponse,
  type SortBy,
} from "@/lib/flights";


type Result = { key: string; data?: FlightSearchResponse; error?: string };

function FlightSearchContent() {
  const router = useRouter();
  const params = useSearchParams();
  const queryKey = params.toString();
  const criteria = useMemo(() => parseCriteria(new URLSearchParams(queryKey)), [queryKey]);
  const ready = Boolean(criteria.origin && criteria.destination && criteria.date);
  const problems = ready ? validateCriteria(criteria) : {};
  const searchable = ready && Object.keys(problems).length === 0;
  const roundTrip = criteria.returnDate !== undefined;

  const [airports, setAirports] = useState<Airport[]>([]);
  const [airportsError, setAirportsError] = useState("");
  const [result, setResult] = useState<Result>({ key: "" });
  const [airlineNames, setAirlineNames] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<{ key: string; out?: string; ret?: string }>({ key: "" });

  useEffect(() => {
    const controller = new AbortController();
    flightsApi.airports(controller.signal).then(
      (list) => {
        if (!controller.signal.aborted) setAirports(list);
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setAirportsError(error instanceof ApiError ? error.message : "Could not load the airport list.");
      },
    );
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    flightsApi.search(criteria, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setResult({ key: queryKey, data });
        // The airline name is on the details record; load it for the flights on this page.
        const ids = [...data.outbound, ...(data.return ?? [])].map((f) => f._id);
        Promise.allSettled(ids.map((id) => flightsApi.details(id, controller.signal))).then((rows) => {
          if (controller.signal.aborted) return;
          const names: Record<string, string> = {};
          rows.forEach((row, i) => {
            if (row.status === "fulfilled" && row.value.airline?.name) names[ids[i]] = row.value.airline.name;
          });
          setAirlineNames((current) => ({ ...current, ...names }));
        });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key: queryKey,
            error: error instanceof ApiError ? error.message : "Flight search is unavailable right now.",
          });
      },
    );
    return () => controller.abort();
  }, [criteria, queryKey, searchable]);

  const airportMap = useMemo(() => new Map(airports.map((a) => [a.iataCode, a])), [airports]);
  const loading = searchable && result.key !== queryKey;
  const data = result.key === queryKey ? result.data : undefined;
  const error = result.key === queryKey ? result.error : undefined;
  const chosen = selection.key === queryKey ? selection : { key: queryKey };
  const seated = criteria.adults + criteria.children;
  const pageCount = data
    ? Math.max(1, Math.ceil(Math.max(data.outboundTotal, data.returnTotal ?? 0) / data.pageSize))
    : 1;

  function go(next: Partial<FlightSearchCriteria>) {
    router.push(`/flights?${criteriaToQuery({ ...criteria, ...next })}`);
  }

  const detailsHref = (id: string) => `/flights/${id}?${criteriaToQuery({ ...criteria, page: 1 })}`;
  const bookingQuery = () => {
    const query = new URLSearchParams(
      criteriaToQuery({ ...criteria, page: 1, sortBy: "price", minPrice: undefined, maxPrice: undefined }),
    );
    if (chosen.out) query.set("out", chosen.out);
    if (chosen.ret) query.set("ret", chosen.ret);
    return query.toString();
  };
  const canContinue = Boolean(chosen.out && (!roundTrip || chosen.ret));
  const outFlight = data?.outbound.find((f) => f._id === chosen.out);
  const retFlight = data?.return?.find((f) => f._id === chosen.ret);
  const selectedTotal =
    (outFlight?.cabins[criteria.cabinClass]?.price ?? 0) * seated +
    (retFlight?.cabins[criteria.cabinClass]?.price ?? 0) * seated;

  return (
    <div className="dusk-theme flights-page">
      <div className="container page-space">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Flights" }]} />
        <span className="section-kicker">FLIGHTS</span>
        <h1>Find your flight</h1>
        <p className="flights-lede">
          Search one-way or round-trip flights. Times are shown in each airport&apos;s local time.{" "}
          <Link href="/flights/seats" className="text-link">
            Try the seat preview
          </Link>
        </p>

        <FlightSearchForm key={queryKey} initial={criteria} airports={airports} airportsError={airportsError} />

        {ready && Object.keys(problems).length > 0 && (
          <Notice error>{Object.values(problems).join(" ")}</Notice>
        )}

        {searchable && (
          <section className="flight-results" aria-labelledby="results-heading" aria-busy={loading}>
            <div className="flight-results-head">
              <div>
                <h2 id="results-heading">
                  {criteria.origin} → {criteria.destination}
                  {roundTrip ? ` → ${criteria.origin}` : ""}
                </h2>
                <p>
                  {formatCabinLabel(criteria.cabinClass)} · {criteria.adults} adult{criteria.adults > 1 ? "s" : ""}
                  {criteria.children ? ` · ${criteria.children} child${criteria.children > 1 ? "ren" : ""}` : ""}
                  {criteria.infants ? ` · ${criteria.infants} infant${criteria.infants > 1 ? "s" : ""}` : ""}
                </p>
              </div>
              <ResultFilters key={queryKey} criteria={criteria} onApply={go} />
            </div>

            {loading && <Skeleton />}
            <Notice error>{error}</Notice>

            {data && (
              <>
                <FlightList
                  title={roundTrip ? `Outbound · ${criteria.date}` : `Flights · ${criteria.date}`}
                  total={data.outboundTotal}
                  flights={data.outbound}
                  emptyText="No flights match this route, date and cabin. Try another date, cabin or a wider price range."
                  render={(flight) => (
                    <FlightCard
                      key={flight._id}
                      flight={flight}
                      cabinClass={criteria.cabinClass}
                      seated={seated}
                      airports={airportMap}
                      airlineName={airlineNames[flight._id]}
                      selected={chosen.out === flight._id}
                      detailsHref={detailsHref(flight._id)}
                      selectLabel={roundTrip ? "Choose outbound" : "Select"}
                      onSelect={() => setSelection({ ...chosen, key: queryKey, out: flight._id })}
                    />
                  )}
                />
                {roundTrip && (
                  <FlightList
                    title={`Return · ${criteria.returnDate}`}
                    total={data.returnTotal ?? 0}
                    flights={data.return ?? []}
                    emptyText="No return flights match. Try another return date."
                    render={(flight) => (
                      <FlightCard
                        key={flight._id}
                        flight={flight}
                        cabinClass={criteria.cabinClass}
                        seated={seated}
                        airports={airportMap}
                        airlineName={airlineNames[flight._id]}
                        selected={chosen.ret === flight._id}
                        detailsHref={detailsHref(flight._id)}
                        selectLabel="Choose return"
                        onSelect={() => setSelection({ ...chosen, key: queryKey, ret: flight._id })}
                      />
                    )}
                  />
                )}
                {pageCount > 1 && (
                  <Pagination page={criteria.page} pageCount={pageCount} onChange={(page) => go({ page })} disabled={loading} />
                )}
              </>
            )}
          </section>
        )}

        {searchable && data && (chosen.out || chosen.ret) && (
          <div className="flight-selection-bar" role="region" aria-label="Your selection">
            <div>
              <strong>{canContinue ? "Ready to book" : roundTrip && !chosen.ret ? "Now choose a return flight" : "Choose an outbound flight"}</strong>
              <span>
                {outFlight ? `${outFlight.flightNumber} out` : ""}
                {retFlight ? ` · ${retFlight.flightNumber} back` : ""}
                {selectedTotal ? ` · fares ${formatMoney(selectedTotal)}` : ""}
              </span>
            </div>
            <button
              type="button"
              className="button"
              disabled={!canContinue}
              onClick={() => router.push(`/flights/book?${bookingQuery()}`)}
            >
              Continue to passengers
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FlightList({
  title,
  total,
  flights,
  emptyText,
  render,
}: {
  title: string;
  total: number;
  flights: FlightSearchResponse["outbound"];
  emptyText: string;
  render(flight: FlightSearchResponse["outbound"][number]): React.ReactNode;
}) {
  return (
    <section className="flight-list" aria-label={title}>
      <h3>
        {title} <span className="flight-count">{total} result{total === 1 ? "" : "s"}</span>
      </h3>
      {flights.length ? flights.map(render) : <EmptyState>{emptyText}</EmptyState>}
    </section>
  );
}

/** FLT-15: inclusive price range and sorting, applied on the server. */
function ResultFilters({
  criteria,
  onApply,
}: {
  criteria: FlightSearchCriteria;
  onApply(next: Partial<FlightSearchCriteria>): void;
}) {
  const [minPrice, setMinPrice] = useState(criteria.minPrice?.toString() ?? "");
  const [maxPrice, setMaxPrice] = useState(criteria.maxPrice?.toString() ?? "");
  const [error, setError] = useState("");
  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const min = minPrice.trim() ? Number(minPrice) : undefined;
    const max = maxPrice.trim() ? Number(maxPrice) : undefined;
    if ((min !== undefined && (!Number.isFinite(min) || min < 0)) || (max !== undefined && (!Number.isFinite(max) || max < 0))) {
      setError("Prices must be zero or more.");
      return;
    }
    if (min !== undefined && max !== undefined && min > max) {
      setError("Minimum price cannot be greater than maximum price.");
      return;
    }
    setError("");
    onApply({ minPrice: min, maxPrice: max, page: 1 });
  }
  return (
    <form className="flight-filters" onSubmit={apply} aria-label="Filter and sort results">
      <FormField label={`Min price (${PLATFORM_CURRENCY})`} type="number" min={0} inputMode="decimal" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
      <FormField label={`Max price (${PLATFORM_CURRENCY})`} type="number" min={0} inputMode="decimal" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
      <button type="submit" className="button button-light">
        Apply
      </button>
      <Select
        label="Sort by"
        value={criteria.sortBy}
        onChange={(e) => onApply({ sortBy: e.target.value as SortBy, page: 1 })}
      >
        <option value="price">Lowest price</option>
        <option value="duration">Shortest duration</option>
        <option value="departureTime">Earliest departure</option>
      </Select>
      {error && <p role="alert" className="field-error flight-filters-error">{error}</p>}
    </form>
  );
}

export function FlightSearch() {
  return (
    <Suspense fallback={<Skeleton />}>
      <FlightSearchContent />
    </Suspense>
  );
}
