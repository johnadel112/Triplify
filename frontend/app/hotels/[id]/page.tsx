"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { FormField } from "@/components/form-field";
import { describeHotelTiers, HotelStars, RatingSummary } from "@/components/hotels/hotel-bits";
import { Breadcrumbs, EmptyState, Notice, Pagination, Select, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/bookings";
import {
  hotelCriteriaToQuery,
  hotelsApi,
  nightsBetween,
  parseHotelCriteria,
  stayEstimate,
  validateRoomChoices,
  type AvailableRooms,
  type HotelDetails,
  type HotelReviews,
  type RoomChoice,
} from "@/lib/hotels";

export const dynamic = "force-dynamic";

/** Room choices travel in the URL ("roomId:adults:age.age,...") so a guest keeps them through sign-in. */
function parseSelection(value: string | null): RoomChoice[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => {
      const [roomId, adults, ages] = part.split(":");
      return {
        roomId: roomId ?? "",
        adults: Math.max(1, Number(adults) || 1),
        childrenAges: ages ? ages.split(".").map(Number).filter((n) => Number.isInteger(n)) : [],
      };
    })
    .filter((c) => /^[a-f\d]{24}$/i.test(c.roomId));
}
const encodeSelection = (choices: RoomChoice[]) =>
  choices.map((c) => `${c.roomId}:${c.adults}:${c.childrenAges.join(".")}`).join(",");

function HotelDetailsContent() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const criteria = parseHotelCriteria(new URLSearchParams(params.toString()));
  const [checkIn, setCheckIn] = useState(criteria.checkInDate);
  const [checkOut, setCheckOut] = useState(criteria.checkOutDate);
  const stayKey = `${checkIn}|${checkOut}`;
  const validStay = Boolean(checkIn && checkOut && checkOut > checkIn && nightsBetween(checkIn, checkOut) <= 30);

  const [hotel, setHotel] = useState<{ id: string; data?: HotelDetails; error?: string }>({ id: "" });
  const [reviewPage, setReviewPage] = useState(1);
  const [reviews, setReviews] = useState<{ key: string; data?: HotelReviews }>({ key: "" });
  const [rooms, setRooms] = useState<{ key: string; data?: AvailableRooms; error?: string }>({ key: "" });
  const [choices, setChoices] = useState<RoomChoice[]>(() => parseSelection(params.get("sel")));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    hotelsApi.details(id, controller.signal).then(
      (data) => !controller.signal.aborted && setHotel({ id, data }),
      (e: unknown) =>
        !controller.signal.aborted &&
        setHotel({ id, error: e instanceof ApiError && e.status === 404 ? "This hotel is not available." : "Could not load this hotel." }),
    );
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    hotelsApi.reviews(id, reviewPage, controller.signal).then(
      (data) => !controller.signal.aborted && setReviews({ key: `${id}|${reviewPage}`, data }),
      () => !controller.signal.aborted && setReviews({ key: `${id}|${reviewPage}` }),
    );
    return () => controller.abort();
  }, [id, reviewPage]);

  useEffect(() => {
    if (!validStay) return;
    const controller = new AbortController();
    hotelsApi.availableRooms(id, checkIn, checkOut, controller.signal).then(
      (data) => !controller.signal.aborted && setRooms({ key: stayKey, data }),
      (e: unknown) =>
        !controller.signal.aborted &&
        setRooms({ key: stayKey, error: e instanceof ApiError ? e.message : "Could not load available rooms." }),
    );
    return () => controller.abort();
  }, [id, checkIn, checkOut, stayKey, validStay]);

  const details = hotel.id === id ? hotel.data : undefined;
  const available = rooms.key === stayKey ? rooms.data : undefined;
  const roomMap = useMemo(() => new Map((available?.rooms ?? []).map((r) => [r.id, r])), [available]);
  const activeChoices = choices.filter((c) => roomMap.has(c.roomId));
  const nights = validStay ? nightsBetween(checkIn, checkOut) : 0;
  const estimate = stayEstimate(activeChoices, roomMap, nights);
  const backHref = criteria.city || criteria.country ? `/hotels?${hotelCriteriaToQuery({ ...criteria, checkInDate: checkIn, checkOutDate: checkOut })}` : "/hotels";

  function toggleRoom(roomId: string) {
    setChoices((list) =>
      list.some((c) => c.roomId === roomId) ? list.filter((c) => c.roomId !== roomId) : [...list, { roomId, adults: 1, childrenAges: [] }],
    );
  }
  function updateChoice(roomId: string, change: Partial<RoomChoice>) {
    setChoices((list) => list.map((c) => (c.roomId === roomId ? { ...c, ...change } : c)));
    setErrors((e) => {
      const next = { ...e };
      delete next[roomId];
      return next;
    });
  }

  async function reserve() {
    const found = validateRoomChoices(activeChoices, roomMap);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (!user) {
      // ACC-10: sign in, then come back to these dates and rooms.
      const back = new URLSearchParams(params.toString());
      back.set("checkInDate", checkIn);
      back.set("checkOutDate", checkOut);
      back.set("sel", encodeSelection(activeChoices));
      router.push(`/login?next=${encodeURIComponent(`${pathname}?${back}`)}`);
      return;
    }
    if (user.role !== "USER") {
      setError("Hotels are booked from a traveler account.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const held = await hotelsApi.reserve(id, checkIn, checkOut, activeChoices);
      router.push(`/checkout?type=HOTEL&bookingId=${encodeURIComponent(held.id)}`);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? "One of those rooms was just taken. The list has been refreshed; please choose again."
          : e instanceof ApiError
            ? e.message
            : "Could not reserve these rooms.",
      );
      if (e instanceof ApiError && e.status === 409) {
        setChoices([]);
        setRooms({ key: "" });
      }
      setBusy(false);
    }
  }

  if (hotel.id !== id) return <Shell back={backHref}><Skeleton /></Shell>;
  if (!details) return <Shell back={backHref}><Notice error>{hotel.error}</Notice></Shell>;

  const reviewData = reviews.key === `${id}|${reviewPage}` ? reviews.data : undefined;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Shell back={backHref} name={details.name}>
      <div className="page-header-row">
        <div>
          <h1>{details.name}</h1>
          <HotelStars count={details.starClass} />
          <p className="flights-lede">
            {details.address} · {details.city}, {details.country}
          </p>
          {reviewData && <RatingSummary average={reviewData.averageRating} count={reviewData.ratingCount} />}
        </div>
        <Link href={backHref} className="button button-light">
          Back to results
        </Link>
      </div>

      {details.images.length > 0 && (
        <div className="hotel-gallery" aria-label="Hotel photos">
          {details.images.slice(0, 5).map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- hotel photos come from uploads or external URLs
            <img key={src} src={src} alt={`${details.name} photo ${i + 1}`} loading={i ? "lazy" : "eager"} />
          ))}
        </div>
      )}

      <div className="flight-policy-grid">
        <section className="card-panel" aria-labelledby="about-heading">
          <h2 id="about-heading">About this hotel</h2>
          <p>{details.description}</p>
          {details.amenities.length > 0 && (
            <ul className="hotel-amenity-list" aria-label="Amenities">
              {details.amenities.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
        </section>
        <section className="card-panel" aria-labelledby="policy-heading">
          <h2 id="policy-heading">Policies</h2>
          <ul className="flight-policy-list">
            <li>Check-in from <strong>{details.checkInTime ?? "15:00"}</strong>, check-out by <strong>{details.checkOutTime ?? "11:00"}</strong> (hotel local time, {details.timeZone}).</li>
            {details.cancellationTiers.length ? describeHotelTiers(details.cancellationTiers).map((line) => <li key={line}>{line}</li>) : <li>Reservations are non-refundable.</li>}
          </ul>
        </section>
      </div>

      <section className="card-panel" aria-labelledby="rooms-heading">
        <h2 id="rooms-heading">Available rooms</h2>
        <div className="hotel-stay-dates">
          <FormField label="Check-in" type="date" min={today} value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
          <FormField label="Check-out" type="date" min={checkIn || today} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
        </div>
        {!validStay ? (
          <p className="field-hint">Choose check-in and check-out dates (up to 30 nights) to see free rooms.</p>
        ) : rooms.key !== stayKey ? (
          <Skeleton />
        ) : rooms.error ? (
          <Notice error>{rooms.error}</Notice>
        ) : !available?.rooms.length ? (
          <EmptyState>No rooms are free for these dates. Try other dates.</EmptyState>
        ) : (
          <ul className="hotel-room-list">
            {available.rooms.map((room) => {
              const choice = activeChoices.find((c) => c.roomId === room.id);
              return (
                <li key={room.id} className={`hotel-room card-panel${choice ? " is-selected" : ""}`}>
                  <div className="hotel-room-info">
                    <strong>
                      {room.name} · {room.type}
                    </strong>
                    <span>
                      {room.beds} bed{room.beds === 1 ? "" : "s"} · sleeps up to {room.maxOccupancy}
                    </span>
                  </div>
                  <div className="hotel-room-price">
                    <strong>{formatMoney(room.pricePerNight)}</strong>
                    <span>per night · {formatMoney(room.stayTotal)} total</span>
                  </div>
                  <button type="button" className={choice ? "button" : "button button-light"} aria-pressed={Boolean(choice)} onClick={() => toggleRoom(room.id)}>
                    {choice ? "Selected" : "Select room"}
                  </button>
                  {choice && (
                    <div className="hotel-room-guests">
                      <Select label="Adults" value={choice.adults} onChange={(e) => updateChoice(room.id, { adults: Number(e.target.value) })}>
                        {Array.from({ length: room.maxOccupancy }, (_, n) => n + 1).map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </Select>
                      <Select
                        label="Children"
                        value={choice.childrenAges.length}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          updateChoice(room.id, { childrenAges: Array.from({ length: n }, (_, i) => choice.childrenAges[i] ?? 8) });
                        }}
                      >
                        {Array.from({ length: Math.max(0, room.maxOccupancy - 1) + 1 }, (_, n) => n).map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </Select>
                      {choice.childrenAges.map((age, i) => (
                        <Select
                          key={i}
                          label={`Child ${i + 1} age`}
                          value={age}
                          onChange={(e) => {
                            const ages = [...choice.childrenAges];
                            ages[i] = Number(e.target.value);
                            updateChoice(room.id, { childrenAges: ages });
                          }}
                        >
                          {Array.from({ length: 18 }, (_, n) => n).map((n) => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                        </Select>
                      ))}
                      {errors[room.id] && <p role="alert" className="field-error">{errors[room.id]}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {activeChoices.length > 0 && (
        <div className="flight-selection-bar" role="region" aria-label="Your rooms">
          <div>
            <strong>
              {activeChoices.length} room{activeChoices.length === 1 ? "" : "s"} · {nights} night{nights === 1 ? "" : "s"}
            </strong>
            <span>
              {formatMoney(estimate.nightly)} per night · total {formatMoney(estimate.total)} · held for 10 minutes while you pay
            </span>
          </div>
          <button type="button" className="button" onClick={reserve} disabled={busy}>
            {busy ? "Reserving…" : user ? "Reserve and pay" : "Sign in to reserve"}
          </button>
        </div>
      )}
      <Notice error>{error || errors.rooms}</Notice>

      <section className="card-panel" aria-labelledby="reviews-heading">
        <h2 id="reviews-heading">Guest reviews</h2>
        {!reviewData ? (
          <Skeleton />
        ) : !reviewData.items.length ? (
          <EmptyState>No reviews yet. Guests can review after their stay.</EmptyState>
        ) : (
          <>
            <ul className="hotel-reviews">
              {reviewData.items.map((r) => (
                <li key={r.id}>
                  <div className="hotel-review-head">
                    <strong>{r.author.name}</strong>
                    <span aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                    <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</time>
                  </div>
                  {r.text && <p>{r.text}</p>}
                  {r.moderatorReply && <p className="hotel-review-reply">Reply from the hotel: {r.moderatorReply}</p>}
                </li>
              ))}
            </ul>
            {reviewData.pageCount > 1 && <Pagination page={reviewPage} pageCount={reviewData.pageCount} onChange={setReviewPage} />}
          </>
        )}
      </section>
    </Shell>
  );
}

function Shell({ back, name, children }: { back: string; name?: string; children: React.ReactNode }) {
  return (
    <div className="dusk-theme flights-page">
      <div className="container page-space">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Hotels", href: back }, { label: name ?? "Hotel" }]} />
        <span className="section-kicker">HOTEL</span>
        {children}
      </div>
    </div>
  );
}

export default function HotelDetailsPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <HotelDetailsContent />
    </Suspense>
  );
}
