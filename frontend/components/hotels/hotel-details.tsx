"use client";

import { ReportButton } from "@/components/report-dialog";
import { FavouriteButton } from "@/components/favourite-button";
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
  Skeleton,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  bookingsApi,
  formatMoney,
  type CreateHotelBookingInput,
} from "@/lib/bookings";
import {
  hotelsApi,
  type AvailableHotelRoom,
  type AvailableRoomsResponse,
  type HotelDetails,
  type HotelReviewsResponse,
} from "@/lib/hotels";

interface StayForm {
  checkInDate: string;
  checkOutDate: string;
  guests: string;
  rooms: string;
}

interface HotelRequest<T> {
  key: string;
  value?: T;
  error?: string;
  notFound?: boolean;
}

interface RoomAllocation {
  adults: string;
  childrenAges: string[];
}

function parseDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp)) return null;
  return new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

function hotelToday(timeZone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const part = (type: string) => parts.find((item) => item.type === type)?.value;
    const year = part("year");
    const month = part("month");
    const day = part("day");
    return year && month && day ? `${year}-${month}-${day}` : null;
  } catch {
    return null;
  }
}

function messageFor(error: unknown, fallback: string) {
  return error instanceof ApiError || error instanceof Error
    ? error.message
    : fallback;
}

function readStay(params: URLSearchParams): StayForm {
  return {
    checkInDate: params.get("checkInDate") ?? "",
    checkOutDate: params.get("checkOutDate") ?? "",
    guests: params.get("guests") ?? "1",
    rooms: params.get("rooms") ?? "1",
  };
}

function safePage(value: string | null) {
  if (!value || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

function allocationFor(room: AvailableHotelRoom, allocation?: RoomAllocation) {
  const adultsValue = allocation?.adults ?? "1";
  const adults = Number(adultsValue);
  const childAges = allocation?.childrenAges ?? [];
  const validAdults =
    /^\d+$/.test(adultsValue) && Number.isInteger(adults) && adults >= 1 && adults <= 20;
  const validChildren = childAges.every(
    (age) => /^\d+$/.test(age) && Number(age) >= 0 && Number(age) <= 17,
  );
  const total = validAdults && validChildren ? adults + childAges.length : null;
  return {
    adults,
    childAges,
    validAdults,
    validChildren,
    total,
    fits: total !== null && total <= room.maxOccupancy,
  };
}

function reservationErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return error instanceof Error
      ? error.message
      : "Could not create the hotel reservation. Please try again.";
  }

  const messages: Record<string, string> = {
    ROOM_NOT_AVAILABLE:
      "One or more rooms are no longer available for these dates. Refresh availability and choose again.",
    ROOM_ALREADY_RESERVED:
      "Another traveler just reserved one of these rooms. Refresh availability and choose again.",
    OCCUPANCY_EXCEEDED:
      "The guest allocation exceeds a selected room's maximum occupancy. Adjust the guests in that room.",
    DUPLICATE_ROOM: "A physical room can only be selected once. Review your room selection.",
    ROOM_NOT_FOUND:
      "A selected room could not be found for this hotel. Refresh availability and choose again.",
    HOTEL_NOT_FOUND: "This hotel could not be found. Return to search and choose another hotel.",
    HOTEL_NOT_BOOKABLE: "This hotel is not accepting reservations right now.",
    HOTEL_POLICY_INCOMPLETE:
      "This hotel cannot accept reservations because its time or check-in policy is incomplete.",
    INVALID_DATE: "One or both stay dates are invalid. Choose the dates again.",
    INVALID_STAY_DATES: "Check-out must be after check-in. Update your stay dates and try again.",
    STAY_TOO_LONG: "Reservations can be no longer than 30 nights. Shorten your stay and try again.",
    CHECK_IN_IN_PAST:
      "Check-in is now in the past at the hotel's location. Choose new stay dates.",
    AUTHENTICATION_REQUIRED: "Sign in to create a hotel reservation.",
    VALIDATION_FAILED: "Some reservation details were rejected. Review the dates and room allocations.",
  };
  const message = messages[error.code ?? ""] ?? error.message;
  if (error.code === "VALIDATION_FAILED" && error.fields) {
    const details = Object.values(error.fields).filter(Boolean).join(" ");
    return details ? `${message} ${details}` : message;
  }
  return message;
}

function RoomSelection({
  hotelId,
  checkInDate,
  checkOutDate,
  rooms,
  nights,
  currency,
  requestedRooms,
  requestedGuests,
  stayValid,
  signInHref,
  onHoldCreated,
  onRefreshAvailability,
}: {
  hotelId: string;
  checkInDate: string;
  checkOutDate: string;
  rooms: AvailableHotelRoom[];
  nights: number;
  currency: string;
  requestedRooms: number | null;
  requestedGuests: number | null;
  stayValid: boolean;
  signInHref: string;
  onHoldCreated(bookingId: string): void;
  onRefreshAvailability(): void;
}) {
  const [selected, setSelected] = useState<Record<string, RoomAllocation>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [availabilityConflict, setAvailabilityConflict] = useState(false);
  const selectedRooms = rooms.filter((room) => selected[room.id]);
  const selectedRoomIds = selectedRooms.map((room) => room.id);
  const hasDuplicateRoomIds = new Set(selectedRoomIds).size !== selectedRoomIds.length;
  const allocatedGuests = selectedRooms.reduce((sum, room) => {
    const allocation = allocationFor(room, selected[room.id]);
    return sum + (allocation.total ?? 0);
  }, 0);
  const combinedTotal = selectedRooms.reduce((sum, room) => sum + room.stayTotal, 0);
  const allocationsValid = selectedRooms.every((room) => {
    const allocation = allocationFor(room, selected[room.id]);
    return allocation.validAdults && allocation.validChildren && allocation.fits;
  });
  const selectionValid =
    stayValid &&
    selectedRooms.length >= 1 &&
    selectedRooms.length <= 10 &&
    !hasDuplicateRoomIds &&
    allocationsValid;

  function selectRoom(room: AvailableHotelRoom, checked: boolean) {
    setSubmitError("");
    setNeedsSignIn(false);
    setAvailabilityConflict(false);
    setSelected((current) => {
      if (!checked) {
        const next = { ...current };
        delete next[room.id];
        return next;
      }
      if (Object.keys(current).length >= 10) return current;
      return { ...current, [room.id]: { adults: "1", childrenAges: [] } };
    });
  }

  function updateAllocation(roomId: string, update: Partial<RoomAllocation>) {
    setSubmitError("");
    setNeedsSignIn(false);
    setAvailabilityConflict(false);
    setSelected((current) => ({
      ...current,
      [roomId]: { ...current[roomId], ...update },
    }));
  }

  async function createReservation() {
    if (!selectionValid || submitting) return;
    const input: CreateHotelBookingInput = {
      hotelId,
      checkInDate,
      checkOutDate,
      rooms: selectedRooms.map((room) => {
        const allocation = allocationFor(room, selected[room.id]);
        return {
          roomId: room.id,
          adults: allocation.adults,
          childrenAges: allocation.childAges.map(Number),
        };
      }),
    };

    setSubmitting(true);
    setSubmitError("");
    setNeedsSignIn(false);
    setAvailabilityConflict(false);
    try {
      const booking = await bookingsApi.createHotelBooking(input);
      onHoldCreated(booking.id);
    } catch (error: unknown) {
      setSubmitError(reservationErrorMessage(error));
      setNeedsSignIn(error instanceof ApiError && error.code === "AUTHENTICATION_REQUIRED");
      setAvailabilityConflict(
        error instanceof ApiError &&
          ["ROOM_NOT_AVAILABLE", "ROOM_ALREADY_RESERVED", "ROOM_NOT_FOUND"].includes(
            error.code ?? "",
          ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="hotel-room-selection">
      <div className="hotel-room-list">
        {rooms.map((room) => {
          const allocation = selected[room.id];
          const values = allocationFor(room, allocation);
          return (
            <article className="subcard hotel-available-room" key={room.id}>
              <div className="hotel-room-heading">
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={Boolean(allocation)}
                    disabled={!allocation && selectedRooms.length >= 10}
                    onChange={(event) => selectRoom(room, event.target.checked)}
                    aria-label={`Select ${room.name}, room ${room.number}`}
                  />
                  <span>
                    <strong>{room.name}</strong> <span>Room {room.number}</span>
                  </span>
                </label>
                <div className="hotel-room-rate">
                  <strong>{formatMoney(room.pricePerNight, currency)}</strong>
                  <span>per night</span>
                  <strong>{formatMoney(room.stayTotal, currency)}</strong>
                  <span>for {nights} {nights === 1 ? "night" : "nights"}</span>
                </div>
              </div>
              <p className="muted-copy">
                {room.type} · {room.beds} {room.beds === 1 ? "bed" : "beds"} ·
                maximum occupancy {room.maxOccupancy}
              </p>
              {allocation && (
                <div className="hotel-allocation-fields">
                  <FormField
                    label={`Adults in room ${room.number}`}
                    type="number"
                    min={1}
                    max={20}
                    step={1}
                    value={allocation.adults}
                    aria-invalid={!values.validAdults || undefined}
                    onChange={(event) =>
                      updateAllocation(room.id, { adults: event.target.value })
                    }
                  />
                  <div className="hotel-children-list">
                    {allocation.childrenAges.map((age, index) => (
                      <div className="hotel-child-age" key={`${room.id}-child-${index}`}>
                        <label htmlFor={`${room.id}-child-${index}`}>
                          Child {index + 1} age (0–17)
                        </label>
                        <select
                          id={`${room.id}-child-${index}`}
                          value={age}
                          aria-label={`Child ${index + 1} age in room ${room.number}`}
                          onChange={(event) => {
                            const childrenAges = [...allocation.childrenAges];
                            childrenAges[index] = event.target.value;
                            updateAllocation(room.id, { childrenAges });
                          }}
                        >
                          <option value="">Choose age</option>
                          {Array.from({ length: 18 }, (_, childAge) => (
                            <option value={childAge} key={childAge}>
                              {childAge}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="hotel-remove-child"
                          onClick={() =>
                            updateAllocation(room.id, {
                              childrenAges: allocation.childrenAges.filter(
                                (_, childIndex) => childIndex !== index,
                              ),
                            })
                          }
                        >
                          Remove child
                        </button>
                      </div>
                    ))}
                  </div>
                  <Button
                    type="button"
                    className="button-secondary"
                    disabled={allocation.childrenAges.length >= 20}
                    onClick={() =>
                      updateAllocation(room.id, {
                        childrenAges: [...allocation.childrenAges, ""],
                      })
                    }
                  >
                    Add child
                  </Button>
                  {(!values.validAdults || !values.validChildren) && (
                    <Notice error>Enter at least one adult and a valid age for each child.</Notice>
                  )}
                  {values.total !== null && values.total > room.maxOccupancy && (
                    <Notice error>
                      This room allows at most {room.maxOccupancy} guests.
                    </Notice>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <aside className="card-panel hotel-allocation-summary" aria-live="polite">
        <h3>Your room allocation</h3>
        <p>
          {selectedRooms.length} {selectedRooms.length === 1 ? "room" : "rooms"} selected
          {requestedRooms !== null ? ` (requested ${requestedRooms})` : ""}
          {requestedGuests !== null
            ? ` · ${allocatedGuests} of ${requestedGuests} requested guests allocated`
            : ` · ${allocatedGuests} guests allocated`}
        </p>
        {requestedRooms !== null && selectedRooms.length !== requestedRooms && (
          <Notice error>
            Your selected room count differs from the {requestedRooms} rooms requested in search.
          </Notice>
        )}
        {requestedGuests !== null && allocatedGuests !== requestedGuests && (
          <Notice error>
            Allocate exactly {requestedGuests} guests to match your search.
          </Notice>
        )}
        {selectedRooms.length > 0 && (
          <p>
            Combined total for {nights} {nights === 1 ? "night" : "nights"}: {" "}
            <strong>{formatMoney(combinedTotal, currency)}</strong>
          </p>
        )}
        {selectedRooms.length === 0 && (
          <p className="muted-copy">Select at least one available room to continue.</p>
        )}
        {selectedRooms.length > 10 && (
          <Notice error>A reservation can include no more than 10 rooms.</Notice>
        )}
        {hasDuplicateRoomIds && (
          <Notice error>A physical room can only be selected once.</Notice>
        )}
        {!stayValid && (
          <Notice error>Choose valid stay dates before creating a reservation.</Notice>
        )}
        <Button
          type="button"
          disabled={!selectionValid || submitting}
          onClick={() => void createReservation()}
        >
          {submitting ? "Creating 10-minute hold…" : "Reserve selected rooms"}
        </Button>
        {submitting && (
          <p role="status" aria-live="polite">
            Creating your reservation and holding the selected rooms…
          </p>
        )}
        {submitError && (
          <div className="hotel-reservation-error">
            <Notice error>{submitError}</Notice>
            {availabilityConflict && (
              <Button type="button" onClick={onRefreshAvailability}>
                Refresh availability
              </Button>
            )}
            {needsSignIn && <Link href={signInHref}>Sign in to continue</Link>}
          </div>
        )}
        <p className="muted-copy">
          Room availability and prices can change. This page has not reserved these rooms.
        </p>
      </aside>
    </div>
  );
}

function HotelDetailsContent({
  hotelId,
  searchKey,
  initialHotel,
}: {
  hotelId: string;
  searchKey: string;
  initialHotel: HotelDetails;
}) {
  const router = useRouter();
  const params = useMemo(() => new URLSearchParams(searchKey), [searchKey]);
  const requestedStay = useMemo(() => readStay(params), [params]);
  const [stay, setStay] = useState<StayForm>(() => requestedStay);
  const [hotelRetry, setHotelRetry] = useState(0);
  const [availabilityRetry, setAvailabilityRetry] = useState(0);
  const [reviewRetry, setReviewRetry] = useState(0);
  // The server already fetched the hotel; the browser only refetches on "Retry".
  const [hotelRequest, setHotelRequest] = useState<HotelRequest<HotelDetails> | null>({
    key: `${hotelId}:0`,
    value: initialHotel,
  });
  const [availabilityRequest, setAvailabilityRequest] = useState<
    HotelRequest<AvailableRoomsResponse> | null
  >(null);
  const [reviewRequest, setReviewRequest] = useState<HotelRequest<HotelReviewsResponse> | null>(null);
  const reviewsPage = safePage(params.get("reviewsPage"));

  const hotelKey = `${hotelId}:${hotelRetry}`;
  const hotel = hotelRequest?.key === hotelKey ? hotelRequest.value : undefined;
  const hotelError = hotelRequest?.key === hotelKey ? hotelRequest.error : undefined;
  const hotelLoading = !hotelRequest || hotelRequest.key !== hotelKey;

  useEffect(() => {
    if (hotelRetry === 0) return;
    const controller = new AbortController();
    hotelsApi
      .getDetails(hotelId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setHotelRequest({ key: hotelKey, value });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setHotelRequest({
            key: hotelKey,
            error: messageFor(error, "Could not load this hotel."),
            notFound: error instanceof ApiError && error.status === 404,
          });
        }
      });
    return () => controller.abort();
  }, [hotelId, hotelKey, hotelRetry]);

  const reviewKey = `${hotelId}:${reviewsPage}:${reviewRetry}`;
  const reviewResult = reviewRequest?.key === reviewKey ? reviewRequest.value : undefined;
  const reviewError = reviewRequest?.key === reviewKey ? reviewRequest.error : undefined;
  const reviewsLoading = !reviewRequest || reviewRequest.key !== reviewKey;

  useEffect(() => {
    const controller = new AbortController();
    hotelsApi
      .listReviews(hotelId, reviewsPage, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setReviewRequest({ key: reviewKey, value });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setReviewRequest({ key: reviewKey, error: messageFor(error, "Could not load reviews.") });
        }
      });
    return () => controller.abort();
  }, [hotelId, reviewKey, reviewsPage]);

  const checkIn = parseDate(stay.checkInDate);
  const checkOut = parseDate(stay.checkOutDate);
  const nights = checkIn !== null && checkOut !== null && checkOut > checkIn
    ? (checkOut - checkIn) / 86_400_000
    : 0;
  const guestCount = /^\d+$/.test(stay.guests) ? Number(stay.guests) : null;
  const roomCount = /^\d+$/.test(stay.rooms) ? Number(stay.rooms) : null;
  const stayErrors: Record<string, string> = {};
  if (!stay.checkInDate) stayErrors.checkInDate = "Choose a check-in date.";
  else if (checkIn === null) stayErrors.checkInDate = "Enter a real calendar date.";
  if (!stay.checkOutDate) stayErrors.checkOutDate = "Choose a check-out date.";
  else if (checkOut === null) stayErrors.checkOutDate = "Enter a real calendar date.";
  if (checkIn !== null && checkOut !== null) {
    if (checkOut <= checkIn) stayErrors.checkOutDate = "Check-out must be after check-in.";
    else if (nights > 30) stayErrors.checkOutDate = "Stays can be no longer than 30 nights.";
  }
  if (guestCount === null || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > 100) {
    stayErrors.guests = "Enter a whole number from 1 to 100.";
  }
  if (roomCount === null || !Number.isInteger(roomCount) || roomCount < 1 || roomCount > 10) {
    stayErrors.rooms = "Enter a whole number from 1 to 10.";
  }
  if (guestCount !== null && roomCount !== null && guestCount < roomCount) {
    stayErrors.guests = "Guest count must be at least the number of rooms.";
  }
  if (hotel && checkIn !== null) {
    const today = hotelToday(hotel.timeZone);
    if (today && stay.checkInDate < today) {
      stayErrors.checkInDate = `Check-in cannot be before today at the hotel (${today}).`;
    } else if (!today) {
      stayErrors.checkInDate = "Could not verify today's date in the hotel's time zone.";
    }
  }
  const datesAreValid = Object.keys(stayErrors).length === 0;
  const availabilityKey = datesAreValid && hotel
    ? `${hotelId}:${stay.checkInDate}:${stay.checkOutDate}:${availabilityRetry}`
    : null;
  const available = availabilityRequest?.key === availabilityKey
    ? availabilityRequest.value
    : undefined;
  const availabilityError = availabilityRequest?.key === availabilityKey
    ? availabilityRequest.error
    : undefined;
  const availabilityLoading = Boolean(datesAreValid && hotel && availabilityKey && !available && !availabilityError);

  useEffect(() => {
    if (!availabilityKey || !hotel) return;
    const controller = new AbortController();
    hotelsApi
      .getAvailableRooms(
        hotelId,
        { checkInDate: stay.checkInDate, checkOutDate: stay.checkOutDate },
        controller.signal,
      )
      .then((value) => {
        if (!controller.signal.aborted) setAvailabilityRequest({ key: availabilityKey, value });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setAvailabilityRequest({
            key: availabilityKey,
            error: messageFor(error, "Could not load available rooms."),
          });
        }
      });
    return () => controller.abort();
  }, [availabilityKey, hotel, hotelId, stay.checkInDate, stay.checkOutDate]);

  function updateStay<K extends keyof StayForm>(key: K, value: StayForm[K]) {
    setStay((current) => ({ ...current, [key]: value }));
  }

  function applyStay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Object.keys(stayErrors).length) return;
    const next = new URLSearchParams(searchKey);
    next.set("checkInDate", stay.checkInDate);
    next.set("checkOutDate", stay.checkOutDate);
    next.set("guests", stay.guests);
    next.set("rooms", stay.rooms);
    next.delete("reviewsPage");
    router.push(`/hotels/${encodeURIComponent(hotelId)}?${next.toString()}`);
  }

  function changeReviewsPage(page: number) {
    const next = new URLSearchParams(searchKey);
    if (page > 1) next.set("reviewsPage", String(page));
    else next.delete("reviewsPage");
    router.push(`/hotels/${encodeURIComponent(hotelId)}?${next.toString()}`);
  }

  function handleHoldCreated(bookingId: string) {
    router.push(`/bookings/hotel/${encodeURIComponent(bookingId)}`);
  }

  const backHref = `/hotels${searchKey ? `?${searchKey}` : ""}`;
  const signInNext = `/hotels/${encodeURIComponent(hotelId)}${searchKey ? `?${searchKey}` : ""}`;

  return (
    <div className="dusk-theme hotels-page"><PageContainer>
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Hotels", href: backHref },
          { label: hotel?.name ?? "Hotel details" },
        ]}
      />
      <p><Link href={backHref}>← Back to hotel results</Link></p>

      {hotelLoading && <Skeleton />}
      {!hotelLoading && hotelError && (
        <section className="card-panel" aria-live="polite">
          <h1>{hotelRequest?.notFound ? "Hotel not found" : "Hotel details unavailable"}</h1>
          <Notice error>{hotelError}</Notice>
          <Button type="button" onClick={() => setHotelRetry((count) => count + 1)}>
            Retry hotel details
          </Button>
        </section>
      )}

      {hotel && (
        <>
          <header className="page-header-row hotel-detail-heading">
            <div>
              <span className="section-kicker">{hotel.city}, {hotel.country}</span>
              <h1>{hotel.name}</h1>
              <p>{hotel.address}</p>
              <FavouriteButton type="HOTEL" targetId={hotelId} title={hotel.name} />
            </div>
            <p className="hotel-stars" aria-label={`${hotel.starClass} out of 5 stars`}>
              {"★".repeat(Math.max(0, Math.min(5, hotel.starClass)))}
            </p>
          </header>

          {hotel.images.length > 0 ? (
            <div className="hotel-detail-gallery" aria-label="Hotel photos">
              {hotel.images.slice(0, 6).map((image, index) => (
                <Image
                  key={`${image}-${index}`}
                  src={image}
                  alt={`${hotel.name} photo ${index + 1}`}
                  width={960}
                  height={640}
                  unoptimized
                />
              ))}
            </div>
          ) : (
            <div className="card-panel"><EmptyState>No photos are available for this hotel.</EmptyState></div>
          )}

          <div className="hotel-detail-layout">
            <main className="hotel-detail-main">
              <section className="card-panel">
                <h2>About this hotel</h2>
                <p className="hotel-detail-description">{hotel.description}</p>
                <h3>Amenities</h3>
                {hotel.amenities.length ? (
                  <ul className="hotel-amenities">
                    {hotel.amenities.map((amenity) => <li key={amenity}>{amenity}</li>)}
                  </ul>
                ) : <p className="muted-copy">No amenities are listed.</p>}
                <div className="hotel-times">
                  <p><strong>Check-in:</strong> {hotel.checkInTime}</p>
                  <p><strong>Check-out:</strong> {hotel.checkOutTime}</p>
                  <p><strong>Time zone:</strong> {hotel.timeZone}</p>
                </div>
              </section>

              <section className="card-panel" aria-labelledby="availability-heading">
                <h2 id="availability-heading">Choose dates and rooms</h2>
                <p className="muted-copy">
                  Select your stay dates and the number of guests and rooms. Availability is checked for these dates.
                </p>
                <form className="hotel-stay-form" onSubmit={applyStay} noValidate>
                  <FormField
                    label="Check-in date"
                    type="date"
                    value={stay.checkInDate}
                    error={stayErrors.checkInDate}
                    onChange={(event) => updateStay("checkInDate", event.target.value)}
                  />
                  <FormField
                    label="Check-out date"
                    type="date"
                    value={stay.checkOutDate}
                    error={stayErrors.checkOutDate}
                    onChange={(event) => updateStay("checkOutDate", event.target.value)}
                  />
                  <FormField
                    label="Total guests"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={stay.guests}
                    error={stayErrors.guests}
                    onChange={(event) => updateStay("guests", event.target.value)}
                  />
                  <FormField
                    label="Rooms requested"
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={stay.rooms}
                    error={stayErrors.rooms}
                    onChange={(event) => updateStay("rooms", event.target.value)}
                  />
                  <Button type="submit">Check availability</Button>
                </form>
                {!datesAreValid && (
                  <Notice>
                    Enter valid dates to check current availability. Check-in must be today or later at the hotel&apos;s location, and stays may be 1–30 nights.
                  </Notice>
                )}
                {datesAreValid && !hotelLoading && hotel && (
                  <div className="hotel-availability-results" aria-live="polite">
                    {availabilityLoading && <Skeleton />}
                    {!availabilityLoading && availabilityError && (
                      <div className="hotel-results-error">
                        <Notice error>{availabilityError}</Notice>
                        <Button type="button" onClick={() => setAvailabilityRetry((count) => count + 1)}>
                          Retry availability
                        </Button>
                      </div>
                    )}
                    {!availabilityLoading && !availabilityError && available?.rooms.length === 0 && (
                      <EmptyState>No rooms are available for these dates. Try changing your stay.</EmptyState>
                    )}
                    {!availabilityLoading && !availabilityError && available?.rooms.length ? (
                      <>
                        <p>
                          {available.rooms.length} available individual rooms · {available.nights} {available.nights === 1 ? "night" : "nights"}
                        </p>
                        <RoomSelection
                          key={`${hotelId}:${available.checkInDate}:${available.checkOutDate}:${availabilityRetry}`}
                          hotelId={hotelId}
                          checkInDate={available.checkInDate}
                          checkOutDate={available.checkOutDate}
                          rooms={available.rooms}
                          nights={available.nights}
                          currency={available.currency}
                          requestedRooms={roomCount}
                          requestedGuests={guestCount}
                          stayValid={datesAreValid}
                          signInHref={`/login?next=${encodeURIComponent(signInNext)}`}
                          onHoldCreated={handleHoldCreated}
                          onRefreshAvailability={() =>
                            setAvailabilityRetry((count) => count + 1)
                          }
                        />
                      </>
                    ) : null}
                  </div>
                )}
              </section>

              <section className="card-panel" aria-labelledby="cancellation-heading">
                <h2 id="cancellation-heading">Cancellation policy</h2>
                {hotel.cancellationTiers.length ? (
                  <ul className="plain-list">
                    {hotel.cancellationTiers.map((tier, index) => (
                      <li key={`${tier.daysBefore}-${index}`}>
                        {tier.daysBefore} or more days before check-in: {tier.refundPercentage}% refund
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted-copy">No cancellation tiers are listed.</p>}
              </section>
            </main>

            <aside className="card-panel hotel-review-panel" aria-labelledby="reviews-heading">
              <h2 id="reviews-heading">Guest reviews</h2>
              {reviewsLoading && <Skeleton />}
              {!reviewsLoading && reviewError && (
                <div>
                  <Notice error>{reviewError}</Notice>
                  <Button type="button" onClick={() => setReviewRetry((count) => count + 1)}>
                    Retry reviews
                  </Button>
                </div>
              )}
              {!reviewsLoading && !reviewError && reviewResult && (
                <>
                  <p className="hotel-live-rating">
                    {reviewResult.averageRating === null
                      ? "No guest rating yet"
                      : `${reviewResult.averageRating.toFixed(1)} / 5`}
                    <span>
                      {reviewResult.ratingCount} {reviewResult.ratingCount === 1 ? "review" : "reviews"}
                    </span>
                  </p>
                  {reviewResult.items.length === 0 ? (
                    <EmptyState>No reviews have been posted for this hotel.</EmptyState>
                  ) : (
                    <div className="hotel-review-list">
                      {reviewResult.items.map((review) => (
                        <article className="hotel-review" key={review.id}>
                          <header>
                            <strong>{review.author.name}</strong>
                            <span aria-label={`${review.rating} out of 5 stars`}>
                              {"★".repeat(Math.max(0, Math.min(5, review.rating)))}
                            </span>
                          </header>
                          <p className="muted-copy">{new Date(review.createdAt).toLocaleDateString()}</p>
                          <p>{review.text || "This guest left a rating without written comments."}</p>
                          {review.moderatorReply && (
                            <div className="hotel-moderator-reply">
                              <strong>Hotel response</strong>
                              <p>{review.moderatorReply.text}</p>
                            </div>
                          )}
                          <ReportButton
                            type="REVIEW"
                            id={review.id}
                            authorId={review.author.id}
                            className="link-button"
                          />
                        </article>
                      ))}
                    </div>
                  )}
                  {reviewResult.pageCount > 1 && (
                    <Pagination
                      page={reviewResult.page}
                      pageCount={reviewResult.pageCount}
                      onChange={changeReviewsPage}
                    />
                  )}
                </>
              )}
            </aside>
          </div>
        </>
      )}
    </PageContainer></div>
  );
}

function HotelRouteContent({ hotelId, initialHotel }: { hotelId: string; initialHotel: HotelDetails }) {
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const contextKey = useMemo(() => {
    const params = new URLSearchParams(searchKey);
    params.delete("reviewsPage");
    return params.toString();
  }, [searchKey]);

  return (
    <HotelDetailsContent
      key={`${hotelId}:${contextKey}`}
      hotelId={hotelId}
      searchKey={searchKey}
      initialHotel={initialHotel}
    />
  );
}

/**
 * The interactive hotel page: stay dates, live room availability, reviews and
 * the favourite heart. The hotel itself comes from the server component.
 */
export function HotelDetailsClient({ hotelId, initialHotel }: { hotelId: string; initialHotel: HotelDetails }) {
  return (
    <Suspense fallback={<div className="dusk-theme hotels-page"><PageContainer><Skeleton /></PageContainer></div>}>
      <HotelRouteContent hotelId={hotelId} initialHotel={initialHotel} />
    </Suspense>
  );
}
