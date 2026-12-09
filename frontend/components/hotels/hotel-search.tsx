"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormField } from "@/components/form-field";
import {
  Breadcrumbs,
  Button,
  EmptyState,
  Notice,
  PageContainer,
  Pagination,
  Select,
  Skeleton,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/bookings";
import {
  hotelsApi,
  type HotelSearchQuery,
  type HotelSearchResponse,
} from "@/lib/hotels";

interface SearchForm {
  city: string;
  country: string;
  checkInDate: string;
  checkOutDate: string;
  guests: string;
  rooms: string;
  minPrice: string;
  maxPrice: string;
  minRating: string;
  sortBy: "price" | "rating";
}

type SearchErrors = Record<string, string>;

function readForm(params: URLSearchParams): SearchForm {
  const rawSort = params.get("sortBy");
  return {
    city: params.get("city") ?? "",
    country: params.get("country") ?? "",
    checkInDate: params.get("checkInDate") ?? "",
    checkOutDate: params.get("checkOutDate") ?? "",
    guests: params.get("guests") ?? "",
    rooms: params.get("rooms") ?? "1",
    minPrice: params.get("minPrice") ?? "",
    maxPrice: params.get("maxPrice") ?? "",
    minRating: params.get("minRating") ?? "",
    sortBy: rawSort === "rating" ? "rating" : "price",
  };
}

function parseCalendarDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp)) return null;
  return new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

function parseNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function validateForm(
  form: SearchForm,
  rawParams?: URLSearchParams,
): { query: HotelSearchQuery | null; errors: SearchErrors } {
  const errors: SearchErrors = {};
  const city = form.city.trim();
  const country = form.country.trim();
  if (!city && !country) errors.destination = "Enter a city or country.";
  if (city.length > 100) errors.city = "Use 100 characters or fewer.";
  if (country.length > 100) errors.country = "Use 100 characters or fewer.";

  const checkIn = parseCalendarDate(form.checkInDate);
  const checkOut = parseCalendarDate(form.checkOutDate);
  if (!form.checkInDate) errors.checkInDate = "Choose a check-in date.";
  else if (checkIn === null) errors.checkInDate = "Enter a real date.";
  if (!form.checkOutDate) errors.checkOutDate = "Choose a check-out date.";
  else if (checkOut === null) errors.checkOutDate = "Enter a real date.";
  if (checkIn !== null && checkOut !== null) {
    if (checkOut <= checkIn) {
      errors.checkOutDate = "Check-out must be after check-in.";
    } else if ((checkOut - checkIn) / 86_400_000 > 30) {
      errors.checkOutDate = "Stays can be no longer than 30 nights.";
    }
  }

  const guests = parseNumber(form.guests);
  const rooms = parseNumber(form.rooms);
  if (guests === null || !Number.isInteger(guests) || guests < 1 || guests > 100) {
    errors.guests = "Enter a whole number from 1 to 100.";
  }
  if (rooms === null || !Number.isInteger(rooms) || rooms < 1 || rooms > 10) {
    errors.rooms = "Enter a whole number from 1 to 10.";
  } else if (guests !== null && guests < rooms) {
    errors.guests = "Guest count must be at least the number of rooms.";
  }

  const minPrice = parseNumber(form.minPrice);
  const maxPrice = parseNumber(form.maxPrice);
  const minRating = parseNumber(form.minRating);
  if (form.minPrice.trim() && (minPrice === null || minPrice < 0)) {
    errors.minPrice = "Enter a price of 0 or more.";
  }
  if (form.maxPrice.trim() && (maxPrice === null || maxPrice < 0.01)) {
    errors.maxPrice = "Enter a price greater than 0.";
  }
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    errors.maxPrice = "Maximum price must be at least the minimum price.";
  }
  if (
    form.minRating.trim() &&
    (minRating === null || minRating < 1 || minRating > 5)
  ) {
    errors.minRating = "Enter a rating from 1 to 5.";
  }
  if (rawParams?.has("sortBy") && !["price", "rating"].includes(rawParams.get("sortBy") ?? "")) {
    errors.sortBy = "Choose price or rating sorting.";
  }
  const pageValue = rawParams?.get("page");
  if (pageValue !== undefined && pageValue !== null) {
    const page = Number(pageValue);
    if (!Number.isInteger(page) || page < 1 || page > 100000) {
      errors.page = "The page number in this link is invalid.";
    }
  }

  if (Object.keys(errors).length) return { query: null, errors };
  const page = rawParams?.has("page") ? Number(rawParams.get("page")) : 1;
  return {
    query: {
      city: city || undefined,
      country: country || undefined,
      checkInDate: form.checkInDate,
      checkOutDate: form.checkOutDate,
      guests: guests as number,
      rooms: rooms as number,
      minPrice: minPrice ?? undefined,
      maxPrice: maxPrice ?? undefined,
      minRating: minRating ?? undefined,
      sortBy: form.sortBy,
      page,
    },
    errors,
  };
}

function buildSearchUrl(form: SearchForm, page = 1) {
  const params = new URLSearchParams();
  for (const key of ["city", "country"] as const) {
    const value = form[key].trim();
    if (value) params.set(key, value);
  }
  params.set("checkInDate", form.checkInDate);
  params.set("checkOutDate", form.checkOutDate);
  params.set("guests", form.guests);
  params.set("rooms", form.rooms || "1");
  for (const key of ["minPrice", "maxPrice", "minRating"] as const) {
    const value = form[key].trim();
    if (value) params.set(key, value);
  }
  params.set("sortBy", form.sortBy);
  if (page > 1) params.set("page", String(page));
  return `/hotels?${params.toString()}`;
}

function hotelDetailsUrl(hotelId: string, form: SearchForm, page: number) {
  const searchUrl = buildSearchUrl(form, page);
  return `/hotels/${encodeURIComponent(hotelId)}${searchUrl.slice("/hotels".length)}`;
}

function HotelsSearchContent() {
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  return <HotelsSearchResults key={searchKey} searchKey={searchKey} />;
}

function HotelsSearchResults({ searchKey }: { searchKey: string }) {
  const router = useRouter();
  const hasSearch = useMemo(() => {
    const params = new URLSearchParams(searchKey);
    return ["city", "country", "checkInDate", "checkOutDate", "guests"].some(
      (key) => params.has(key),
    );
  }, [searchKey]);
  const parsedUrl = useMemo(() => {
    const params = new URLSearchParams(searchKey);
    const form = readForm(params);
    return {
      form,
      ...validateForm(form, params),
    };
  }, [searchKey]);

  const [form, setForm] = useState<SearchForm>(() => parsedUrl.form);
  const [validation, setValidation] = useState<SearchErrors>({});
  const [retry, setRetry] = useState(0);
  const [settledSearch, setSettledSearch] = useState<{
    requestKey: string;
    response?: HotelSearchResponse;
    error?: string;
  } | null>(null);
  const searchRequestKey = parsedUrl.query
    ? JSON.stringify(parsedUrl.query)
    : null;
  const activeRequestKey = searchRequestKey
    ? `${searchRequestKey}:${retry}`
    : null;

  useEffect(() => {
    if (!hasSearch || !parsedUrl.query || !activeRequestKey) return;

    const controller = new AbortController();
    hotelsApi
      .search(parsedUrl.query, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setSettledSearch({ requestKey: activeRequestKey, response });
        }
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setSettledSearch({
            requestKey: activeRequestKey,
            error:
              requestError instanceof ApiError
              ? requestError.message
              : "Could not load hotel search results. Please try again.",
          });
        }
      });

    return () => controller.abort();
  }, [activeRequestKey, hasSearch, parsedUrl.query]);

  const searchIsSettled =
    activeRequestKey !== null &&
    settledSearch?.requestKey === activeRequestKey;
  const loading = Boolean(hasSearch && parsedUrl.query && !searchIsSettled);
  const results = searchIsSettled ? settledSearch?.response ?? null : null;
  const error = searchIsSettled ? settledSearch?.error ?? "" : "";

  function updateForm<K extends keyof SearchForm>(key: K, value: SearchForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateForm(form);
    setValidation(checked.errors);
    if (!checked.query) return;
    router.push(buildSearchUrl(form));
  }

  function changePage(page: number) {
    router.push(buildSearchUrl(parsedUrl.form, page));
  }

  const visibleErrors = {
    ...(hasSearch ? parsedUrl.errors : {}),
    ...validation,
  };

  return (
    <div className="dusk-theme hotels-page"><PageContainer>
      <Breadcrumbs
        items={[{ label: "Home", href: "/" }, { label: "Hotels" }]}
      />
      <header className="page-header-row hotel-search-heading">
        <div>
          <span className="section-kicker">HOTEL SEARCH</span>
          <h1>Find a stay that fits your trip.</h1>
          <p>Compare available rooms, guest ratings and total stay prices.</p>
        </div>
      </header>

      <form className="filters hotel-search-form" onSubmit={submitSearch} noValidate>
        <div className="hotel-search-destination">
          <FormField
            label="City"
            name="city"
            autoComplete="address-level2"
            maxLength={100}
            value={form.city}
            error={visibleErrors.city || visibleErrors.destination}
            onChange={(event) => updateForm("city", event.target.value)}
          />
          <FormField
            label="Country"
            name="country"
            autoComplete="country-name"
            maxLength={100}
            value={form.country}
            error={visibleErrors.country}
            onChange={(event) => updateForm("country", event.target.value)}
          />
        </div>
        <FormField
          label="Check-in"
          name="checkInDate"
          type="date"
          value={form.checkInDate}
          error={visibleErrors.checkInDate}
          onChange={(event) => updateForm("checkInDate", event.target.value)}
        />
        <FormField
          label="Check-out"
          name="checkOutDate"
          type="date"
          value={form.checkOutDate}
          error={visibleErrors.checkOutDate}
          onChange={(event) => updateForm("checkOutDate", event.target.value)}
        />
        <FormField
          label="Total guests"
          name="guests"
          type="number"
          min={1}
          max={100}
          step={1}
          value={form.guests}
          error={visibleErrors.guests}
          onChange={(event) => updateForm("guests", event.target.value)}
        />
        <FormField
          label="Rooms"
          name="rooms"
          type="number"
          min={1}
          max={10}
          step={1}
          value={form.rooms}
          error={visibleErrors.rooms}
          onChange={(event) => updateForm("rooms", event.target.value)}
        />
        <FormField
          label="Minimum price / night"
          name="minPrice"
          type="number"
          min={0}
          step="0.01"
          value={form.minPrice}
          error={visibleErrors.minPrice}
          onChange={(event) => updateForm("minPrice", event.target.value)}
        />
        <FormField
          label="Maximum price / night"
          name="maxPrice"
          type="number"
          min={0.01}
          step="0.01"
          value={form.maxPrice}
          error={visibleErrors.maxPrice}
          onChange={(event) => updateForm("maxPrice", event.target.value)}
        />
        <FormField
          label="Minimum rating"
          name="minRating"
          type="number"
          min={1}
          max={5}
          step="0.1"
          value={form.minRating}
          error={visibleErrors.minRating}
          onChange={(event) => updateForm("minRating", event.target.value)}
        />
        <div className="hotel-sort-field">
          <Select
            label="Sort by"
            value={form.sortBy}
            aria-invalid={Boolean(visibleErrors.sortBy)}
            onChange={(event) =>
              updateForm("sortBy", event.target.value as SearchForm["sortBy"])
            }
          >
            <option value="price">Price</option>
            <option value="rating">Rating</option>
          </Select>
          {visibleErrors.sortBy && (
            <span className="field-error" role="alert">
              {visibleErrors.sortBy}
            </span>
          )}
        </div>
        <Button type="submit">Search hotels</Button>
      </form>

      {visibleErrors.page && <Notice error>{visibleErrors.page}</Notice>}
      {!hasSearch && !Object.keys(validation).length && (
        <EmptyState>
          Enter a city or country, dates and guest count to see available hotels.
        </EmptyState>
      )}
      {hasSearch && !parsedUrl.query && (
        <Notice error>
          Check the search details above. Correct the highlighted fields and
          search again.
        </Notice>
      )}

      {hasSearch && parsedUrl.query && (
        <section className="hotel-results" aria-label="Hotel search results" aria-live="polite">
          {loading && <Skeleton />}
          {!loading && error && (
            <div className="hotel-results-error">
              <Notice error>{error}</Notice>
              <Button type="button" onClick={() => setRetry((count) => count + 1)}>
                Retry search
              </Button>
            </div>
          )}
          {!loading && !error && results && results.items.length === 0 && (
            <EmptyState>
              No available hotels match these dates and filters. Try changing
              your destination or price range.
            </EmptyState>
          )}
          {!loading && !error && results && results.items.length > 0 && (
            <>
              <p className="hotel-results-count">
                {results.total} {results.total === 1 ? "hotel" : "hotels"} found
              </p>
              <div className="hotel-results-list">
                {results.items.map((hotel) => {
                  const detailsUrl = hotelDetailsUrl(
                    hotel.id,
                    parsedUrl.form,
                    parsedUrl.query?.page ?? 1,
                  );
                  return (
                    <article className="card-panel hotel-result-card" key={hotel.id}>
                    {hotel.images[0] ? (
                      <Link
                        href={detailsUrl}
                        className="hotel-result-image-link"
                        aria-label={`View ${hotel.name}`}
                      >
                        <Image
                          src={hotel.images[0]}
                          alt={`${hotel.name} in ${hotel.city}`}
                          width={640}
                          height={420}
                          unoptimized
                          className="hotel-result-image"
                        />
                      </Link>
                    ) : (
                      <div className="hotel-result-image hotel-result-image--empty" aria-hidden="true">
                        Image unavailable
                      </div>
                    )}
                    <div className="hotel-result-main">
                      <div className="hotel-result-title-row">
                        <div>
                          <span className="section-kicker">
                            {hotel.city}, {hotel.country}
                          </span>
                          <h2>
                            <Link href={detailsUrl}>{hotel.name}</Link>
                          </h2>
                        </div>
                        <span
                          className="hotel-stars"
                          aria-label={`${hotel.starClass} out of 5 stars`}
                        >
                          {"★".repeat(hotel.starClass)}
                        </span>
                      </div>
                      <p className="hotel-result-address">{hotel.address}</p>
                      <p className="hotel-result-description">{hotel.description}</p>
                      <p className="hotel-review-summary">
                        {hotel.averageRating === null
                          ? "No guest reviews yet"
                          : `${hotel.averageRating.toFixed(1)} / 5 · ${hotel.ratingCount} ${hotel.ratingCount === 1 ? "review" : "reviews"}`}
                      </p>
                      <div className="hotel-suggested-rooms">
                        <h3>Suggested rooms</h3>
                        {hotel.suggestedRooms.map((room) => (
                          <div className="hotel-suggested-room" key={room.id}>
                            <div>
                              <strong>{room.name}</strong>
                              <span>
                                {room.type} · {room.beds} {room.beds === 1 ? "bed" : "beds"} · up to {room.maxOccupancy} guests
                              </span>
                            </div>
                            <span>
                              {formatMoney(room.pricePerNight, hotel.currency)} / night
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <aside className="hotel-result-pricing" aria-label={`Price for ${hotel.name}`}>
                      <div>
                        <span>From / room / night</span>
                        <strong>
                          {formatMoney(
                            hotel.cheapestQualifyingRoomPricePerNight,
                            hotel.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>Suggested rooms per night</span>
                        <strong>{formatMoney(hotel.nightlyRoomsTotal, hotel.currency)}</strong>
                      </div>
                      <div className="hotel-stay-total">
                        <span>Total for {hotel.nights} {hotel.nights === 1 ? "night" : "nights"}</span>
                        <strong>{formatMoney(hotel.stayTotal, hotel.currency)}</strong>
                      </div>
                      <Link className="button" href={detailsUrl}>
                        View hotel
                      </Link>
                    </aside>
                    </article>
                  );
                })}
              </div>
              {results.pageCount > 1 && (
                <Pagination
                  page={results.page}
                  pageCount={results.pageCount}
                  disabled={loading}
                  onChange={changePage}
                />
              )}
            </>
          )}
        </section>
      )}
    </PageContainer></div>
  );
}

export default function HotelsPage() {
  return (
    <Suspense
      fallback={
        <div className="dusk-theme hotels-page"><PageContainer>
          <Skeleton />
        </PageContainer></div>
      }
    >
      <HotelsSearchContent />
    </Suspense>
  );
}
