"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormField } from "@/components/form-field";
import { HotelStars, RatingSummary } from "@/components/hotels/hotel-bits";
import { Breadcrumbs, EmptyState, Notice, Pagination, Select, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/bookings";
import {
  hotelCriteriaToQuery,
  hotelsApi,
  parseHotelCriteria,
  validateHotelCriteria,
  type City,
  type Country,
  type HotelCriteria,
  type HotelSearchResult,
  type HotelSort,
  type Page,
} from "@/lib/hotels";

export const dynamic = "force-dynamic";

function HotelSearchContent() {
  const router = useRouter();
  const params = useSearchParams();
  const queryKey = params.toString();
  const criteria = useMemo(() => parseHotelCriteria(new URLSearchParams(queryKey)), [queryKey]);
  const ready = Boolean((criteria.city || criteria.country) && criteria.checkInDate && criteria.checkOutDate);
  const problems = ready ? validateHotelCriteria(criteria) : {};
  const searchable = ready && Object.keys(problems).length === 0;

  const [places, setPlaces] = useState<{ cities: City[]; countries: Country[]; error?: string }>({ cities: [], countries: [] });
  const [result, setResult] = useState<{ key: string; data?: Page<HotelSearchResult>; error?: string }>({ key: "" });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([hotelsApi.cities(controller.signal), hotelsApi.countries(controller.signal)]).then(
      ([cities, countries]) => {
        if (!controller.signal.aborted)
          setPlaces({
            cities: [...cities].sort((a, b) => a.name.localeCompare(b.name)),
            countries: [...countries].sort((a, b) => a.name.localeCompare(b.name)),
          });
      },
      () => {
        if (!controller.signal.aborted) setPlaces({ cities: [], countries: [], error: "Could not load the destination list." });
      },
    );
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    hotelsApi.search(criteria, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key: queryKey, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({ key: queryKey, error: error instanceof ApiError ? error.message : "Hotel search is unavailable right now." });
      },
    );
    return () => controller.abort();
  }, [criteria, queryKey, searchable]);

  const loading = searchable && result.key !== queryKey;
  const data = result.key === queryKey ? result.data : undefined;
  const go = (next: Partial<HotelCriteria>) => router.push(`/hotels?${hotelCriteriaToQuery({ ...criteria, ...next })}`);
  const stayQuery = hotelCriteriaToQuery({
    checkInDate: criteria.checkInDate,
    checkOutDate: criteria.checkOutDate,
    guests: criteria.guests,
    rooms: criteria.rooms,
  });

  return (
    <div className="dusk-theme flights-page">
      <div className="container page-space">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Hotels" }]} />
        <span className="section-kicker">HOTELS</span>
        <h1>Find a place to stay</h1>
        <p className="flights-lede">Search by city or country, choose your dates and how many guests and rooms you need.</p>

        <HotelSearchForm key={queryKey} initial={criteria} cities={places.cities} countries={places.countries} error={places.error} />

        {ready && Object.keys(problems).length > 0 && <Notice error>{Object.values(problems).join(" ")}</Notice>}

        {searchable && (
          <section className="flight-results" aria-labelledby="hotel-results-heading" aria-busy={loading}>
            <div className="flight-results-head">
              <div>
                <h2 id="hotel-results-heading">
                  {criteria.city || places.countries.find((c) => c.code === criteria.country)?.name || criteria.country}
                </h2>
                <p>
                  {criteria.checkInDate} → {criteria.checkOutDate} · {criteria.guests} guest{criteria.guests === 1 ? "" : "s"} ·{" "}
                  {criteria.rooms} room{criteria.rooms === 1 ? "" : "s"}
                </p>
              </div>
              <HotelFilters key={queryKey} criteria={criteria} onApply={go} />
            </div>
            {loading && <Skeleton />}
            <Notice error>{result.key === queryKey ? result.error : undefined}</Notice>
            {data && (
              <>
                <p className="flight-count">
                  {data.total} hotel{data.total === 1 ? "" : "s"} with rooms for your stay
                </p>
                {data.items.length ? (
                  <div className="hotel-results">
                    {data.items.map((hotel) => (
                      <HotelCard key={hotel.id} hotel={hotel} href={`/hotels/${hotel.id}?${stayQuery}`} />
                    ))}
                  </div>
                ) : (
                  <EmptyState>No hotels have rooms for these dates and guests. Try other dates, fewer rooms or a wider price range.</EmptyState>
                )}
                {data.pageCount > 1 && (
                  <Pagination page={criteria.page} pageCount={data.pageCount} onChange={(page) => go({ page })} disabled={loading} />
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function HotelSearchForm({
  initial,
  cities,
  countries,
  error,
}: {
  initial: HotelCriteria;
  cities: City[];
  countries: Country[];
  error?: string;
}) {
  const router = useRouter();
  const [city, setCity] = useState(initial.city);
  const [country, setCountry] = useState(initial.country);
  const [checkInDate, setCheckIn] = useState(initial.checkInDate);
  const [checkOutDate, setCheckOut] = useState(initial.checkOutDate);
  const [guests, setGuests] = useState(initial.guests);
  const [rooms, setRooms] = useState(initial.rooms);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const today = new Date().toISOString().slice(0, 10);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: HotelCriteria = { ...initial, city, country, checkInDate, checkOutDate, guests, rooms, page: 1 };
    const found = validateHotelCriteria(next);
    setErrors(found);
    if (!Object.keys(found).length) router.push(`/hotels?${hotelCriteriaToQuery(next)}`);
  }

  return (
    <form className="flight-search card-panel" onSubmit={submit} noValidate aria-label="Search hotels">
      <Notice error>{error}</Notice>
      <div className="hotel-search-grid">
        <Select label="City" value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">Any city</option>
          {cities.map((c) => (
            <option key={c.code} value={c.name}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select label="Country" value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="">Any country</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </Select>
        <FormField label="Check-in" type="date" min={today} value={checkInDate} onChange={(e) => setCheckIn(e.target.value)} error={errors.checkInDate} required />
        <FormField label="Check-out" type="date" min={checkInDate || today} value={checkOutDate} onChange={(e) => setCheckOut(e.target.value)} error={errors.checkOutDate} required />
        <FormField label="Guests" type="number" min={1} max={100} value={guests} onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))} error={errors.guests} />
        <FormField label="Rooms" type="number" min={1} max={10} value={rooms} onChange={(e) => setRooms(Math.min(10, Math.max(1, Number(e.target.value) || 1)))} />
      </div>
      {errors.destination && <p role="alert" className="field-error">{errors.destination}</p>}
      <div className="actions">
        <button className="button" type="submit">
          Search hotels
        </button>
      </div>
    </form>
  );
}

/** HTL-12: inclusive price range per night, minimum average rating and sorting. */
function HotelFilters({ criteria, onApply }: { criteria: HotelCriteria; onApply(next: Partial<HotelCriteria>): void }) {
  const [minPrice, setMinPrice] = useState(criteria.minPrice?.toString() ?? "");
  const [maxPrice, setMaxPrice] = useState(criteria.maxPrice?.toString() ?? "");
  const [minRating, setMinRating] = useState(criteria.minRating?.toString() ?? "");
  const [error, setError] = useState("");
  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const min = minPrice.trim() ? Number(minPrice) : undefined;
    const max = maxPrice.trim() ? Number(maxPrice) : undefined;
    if ((min !== undefined && !(min >= 0)) || (max !== undefined && !(max > 0))) {
      setError("Prices must be positive numbers.");
      return;
    }
    if (min !== undefined && max !== undefined && min > max) {
      setError("Minimum price cannot be greater than maximum price.");
      return;
    }
    setError("");
    onApply({ minPrice: min, maxPrice: max, minRating: minRating ? Number(minRating) : undefined, page: 1 });
  }
  return (
    <form className="flight-filters" onSubmit={apply} aria-label="Filter and sort hotels">
      <FormField label="Min / night (USD)" type="number" min={0} value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
      <FormField label="Max / night (USD)" type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
      <Select label="Rating" value={minRating} onChange={(e) => setMinRating(e.target.value)}>
        <option value="">Any rating</option>
        {[4.5, 4, 3, 2].map((r) => (
          <option key={r} value={r}>
            {r}+
          </option>
        ))}
      </Select>
      <button type="submit" className="button button-light">
        Apply
      </button>
      <Select label="Sort by" value={criteria.sortBy} onChange={(e) => onApply({ sortBy: e.target.value as HotelSort, page: 1 })}>
        <option value="price">Lowest total price</option>
        <option value="rating">Best rated</option>
      </Select>
      {error && <p role="alert" className="field-error flight-filters-error">{error}</p>}
    </form>
  );
}

function HotelCard({ hotel, href }: { hotel: HotelSearchResult; href: string }) {
  return (
    <article className="hotel-card card-panel" aria-label={hotel.name}>
      <div className="hotel-card-photo">
        {hotel.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element -- hotel photos come from uploads or external URLs
          <img src={hotel.images[0]} alt={`${hotel.name}`} loading="lazy" />
        ) : (
          <span aria-hidden="true">{hotel.name.charAt(0)}</span>
        )}
      </div>
      <div className="hotel-card-body">
        <h3>
          <Link href={href}>{hotel.name}</Link>
        </h3>
        <HotelStars count={hotel.starClass} />
        <p className="field-hint">
          {hotel.address} · {hotel.city}
        </p>
        <RatingSummary average={hotel.averageRating} count={hotel.ratingCount} />
        {hotel.amenities.length > 0 && <p className="hotel-amenities">{hotel.amenities.slice(0, 5).join(" · ")}</p>}
      </div>
      <div className="flight-card-price">
        <span>from</span>
        <strong>{formatMoney(hotel.cheapestQualifyingRoomPricePerNight)}</strong>
        <span>per night</span>
        <span>
          {formatMoney(hotel.stayTotal)} for {hotel.nights} night{hotel.nights === 1 ? "" : "s"}, {hotel.roomCount} room
          {hotel.roomCount === 1 ? "" : "s"}
        </span>
        <Link href={href} className="button">
          See rooms
        </Link>
      </div>
    </article>
  );
}

export default function HotelsPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <HotelSearchContent />
    </Suspense>
  );
}
