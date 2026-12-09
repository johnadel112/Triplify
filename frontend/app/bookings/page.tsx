"use client";

import { AirportTime } from "@/components/flights/airport-time";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { ProtectedRoute } from "@/components/protected-route";
import {
  HoldCountdown,
  RefundStatusBadge,
  StatusBadge,
} from "@/components/booking-status-badge";
import { CancelBookingDialog } from "@/components/cancel-booking-dialog";
import {
  Breadcrumbs,
  EmptyState,
  Notice,
  Pagination,
  Select,
  Skeleton,
  Toast,
} from "@/components/ui";
import {
  bookingsApi,
  estimateFlightCancellationQuote,
  formatCabinLabel,
  formatMoney,
  getFlightBookingId,
  hotelGroupForTab,
  isHoldExpired,
  normalizeBookingTab,
  type BookingTab,
  type FlightBooking,
  type HotelBooking,
} from "@/lib/bookings";
import { ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

type TypeFilter = "ALL" | "FLIGHT" | "HOTEL";

type UnifiedItem =
  | {
      kind: "FLIGHT";
      id: string;
      sortTime: number;
      booking: FlightBooking;
    }
  | {
      kind: "HOTEL";
      id: string;
      sortTime: number;
      booking: HotelBooking;
    };

function MyBookingsContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: BookingTab = normalizeBookingTab(searchParams.get("tab"));

  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [flightPage, setFlightPage] = useState(1);
  const [hotelPage, setHotelPage] = useState(1);

  const [flights, setFlights] = useState<FlightBooking[]>([]);
  const [flightTotal, setFlightTotal] = useState(0);
  const [flightPageCount, setFlightPageCount] = useState(1);
  const [flightError, setFlightError] = useState("");

  const [hotels, setHotels] = useState<HotelBooking[]>([]);
  const [hotelTotal, setHotelTotal] = useState(0);
  const [hotelPageCount, setHotelPageCount] = useState(1);
  const [hotelError, setHotelError] = useState("");

  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [toast, setToast] = useState("");
  const [cancelTarget, setCancelTarget] = useState<
    | { bookingType: "FLIGHT"; booking: FlightBooking }
    | { bookingType: "HOTEL"; booking: HotelBooking }
    | null
  >(null);

  const isTraveler = user?.role === "USER";

  useEffect(() => {
    const controller = new AbortController();
    const fetchFlights = typeFilter === "ALL" || typeFilter === "FLIGHT";
    const fetchHotels =
      isTraveler && (typeFilter === "ALL" || typeFilter === "HOTEL");

    Promise.allSettled([
      fetchFlights
        ? bookingsApi.listFlights(tab, flightPage, 10, controller.signal)
        : Promise.resolve(null),
      fetchHotels
        ? bookingsApi.listHotels(
            hotelGroupForTab(tab),
            hotelPage,
            controller.signal,
          )
        : Promise.resolve(null),
    ])
      .then(([flightRes, hotelRes]) => {
        if (controller.signal.aborted) return;

        setFlightError("");
        setHotelError("");

        if (flightRes.status === "fulfilled" && flightRes.value) {
          setFlights(flightRes.value.items);
          setFlightTotal(flightRes.value.total);
          const limit = flightRes.value.limit || 10;
          setFlightPageCount(
            Math.max(1, Math.ceil(flightRes.value.total / limit)),
          );
        } else if (flightRes.status === "rejected") {
          const err = flightRes.reason;
          setFlights([]);
          setFlightTotal(0);
          setFlightError(
            err instanceof ApiError
              ? err.message
              : "Unable to load flight bookings.",
          );
        } else {
          setFlights([]);
          setFlightTotal(0);
        }

        if (hotelRes.status === "fulfilled" && hotelRes.value) {
          setHotels(hotelRes.value.items);
          setHotelTotal(hotelRes.value.total);
          setHotelPageCount(Math.max(1, hotelRes.value.pageCount || 1));
        } else if (hotelRes.status === "rejected") {
          const err = hotelRes.reason;
          setHotels([]);
          setHotelTotal(0);
          setHotelError(
            err instanceof ApiError
              ? err.message
              : "Unable to load hotel reservations.",
          );
        } else {
          setHotels([]);
          setHotelTotal(0);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [flightPage, hotelPage, isTraveler, tab, typeFilter, revision]);

  function reloadBookings() {
    setLoading(true);
    setRevision((v) => v + 1);
  }

  function switchTab(nextTab: BookingTab) {
    setLoading(true);
    setFlightPage(1);
    setHotelPage(1);
    router.replace(`/bookings?tab=${nextTab}`);
  }

  const unified: UnifiedItem[] = [
    ...flights.map((booking) => ({
      kind: "FLIGHT" as const,
      id: getFlightBookingId(booking),
      sortTime: new Date(booking.firstDeparture).getTime(),
      booking,
    })),
    ...hotels.map((booking) => ({
      kind: "HOTEL" as const,
      id: booking.id,
      sortTime: new Date(booking.checkInAt).getTime(),
      booking,
    })),
  ].sort((a, b) => (tab === "upcoming" ? a.sortTime - b.sortTime : b.sortTime - a.sortTime));

  return (
    <div className="container page-space">
      <Breadcrumbs
        items={[
          { label: "Triplify", href: "/" },
          { label: "My bookings" },
        ]}
      />

      <div className="page-header-row">
        <div>
          <span className="section-kicker">MY TRIPS</span>
          <h1>My bookings</h1>
          <p className="lede">
            Track upcoming flights and hotel stays, complete pending checkouts,
            and manage cancellations or refunds.
          </p>
        </div>
        <Link href="/notifications" className="button button-light">
          Notification center
        </Link>
      </div>

      <Toast message={toast} onDismiss={() => setToast("")} />

      {!isTraveler && user && (
        <p className="form-notice warning-notice">
          Signed in as <code>{user.role}</code>. Hotel reservation endpoints are
          restricted to traveler accounts; flight bookings remain visible below.
        </p>
      )}

      <div className="bookings-toolbar">
        <div className="tab-strip" role="tablist" aria-label="Booking groups">
          {(
            [
              ["upcoming", "Upcoming"],
              ["past", "Past"],
              ["cancelled", "Cancelled & expired"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? "tab-btn tab-btn--active" : "tab-btn"}
              onClick={() => switchTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="bookings-filter-box">
          <Select
            label="Reservation type"
            name="typeFilter"
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value as TypeFilter);
              setFlightPage(1);
              setHotelPage(1);
            }}
          >
            <option value="ALL">All reservations</option>
            <option value="FLIGHT">Flights only</option>
            {isTraveler && <option value="HOTEL">Hotels only</option>}
          </Select>
        </div>
      </div>

      <Notice error>{flightError}</Notice>
      <Notice error>{hotelError}</Notice>

      {loading ? (
        <Skeleton />
      ) : unified.length === 0 ? (
        <EmptyState>
          No {tab === "upcoming" ? "upcoming" : tab === "past" ? "past" : "cancelled or expired"}{" "}
          reservations found.
        </EmptyState>
      ) : (
        <div className="stack-list">
          {unified.map((item) => {
            if (item.kind === "FLIGHT") {
              const f = item.booking;
              const firstLeg = f.legs[0];
              const lastLeg = f.legs[f.legs.length - 1];
              const expired = isHoldExpired(f.holdExpiresAt, f.status);
              const cancelEst = estimateFlightCancellationQuote(f);
              const routeLabel = firstLeg
                ? `${firstLeg.departureAirport} → ${lastLeg?.arrivalAirport ?? firstLeg.arrivalAirport}`
                : "Flight reservation";

              return (
                <article
                  key={`flight-${item.id}`}
                  className="card-panel booking-card"
                >
                  <div className="booking-card__top">
                    <div className="booking-card__badges">
                      <span className="badge">FLIGHT</span>
                      <StatusBadge status={expired ? "EXPIRED" : f.status} />
                      {f.refundStatus && (
                        <RefundStatusBadge status={f.refundStatus} />
                      )}
                    </div>
                    <strong className="booking-card__price">
                      {formatMoney(f.totalPrice, f.currency)}
                    </strong>
                  </div>

                  <div className="booking-card__body">
                    <div>
                      <h2>{routeLabel}</h2>
                      <p className="muted-copy">
                        Reference: <code>{f.reference}</code> &bull;{" "}
                        {f.legs.map((l) => `${l.flightNumber} (${formatCabinLabel(l.cabinClass)})`).join(" / ")}{" "}
                        &bull; {f.seatCount} seat(s)
                      </p>
                      <p className="muted-copy">
                        Departure:{" "}
                        <strong>
                          <AirportTime iso={f.firstDeparture} airport={f.legs[0]?.departureAirport ?? ""} />
                        </strong>
                      </p>
                      {f.status === "CANCELLED" && f.refundAmount !== undefined && (
                        <p className="muted-copy">
                          Refund amount:{" "}
                          <strong>{formatMoney(f.refundAmount, f.currency)}</strong>
                        </p>
                      )}
                    </div>

                    {f.status === "PENDING" && f.holdExpiresAt && (
                      <HoldCountdown holdExpiresAt={f.holdExpiresAt} />
                    )}
                  </div>

                  <div className="actions">
                    <Link
                      href={`/bookings/flight/${item.id}`}
                      className="button button-small"
                    >
                      View details
                    </Link>
                    {f.status === "PENDING" && !expired && (
                      <Link
                        href={`/checkout?type=FLIGHT&bookingId=${item.id}`}
                        className="button button-small"
                      >
                        Resume checkout
                      </Link>
                    )}
                    {f.status === "CONFIRMED" && cancelEst.eligible && (
                      <button
                        type="button"
                        className="danger-button"
                        onClick={() =>
                          setCancelTarget({ bookingType: "FLIGHT", booking: f })
                        }
                      >
                        Cancel booking
                      </button>
                    )}
                  </div>
                </article>
              );
            }

            const h = item.booking;
            const expired = isHoldExpired(h.holdExpiresAt, h.status);

            return (
              <article
                key={`hotel-${item.id}`}
                className="card-panel booking-card"
              >
                <div className="booking-card__top">
                  <div className="booking-card__badges">
                    <span className="badge">HOTEL</span>
                    <StatusBadge status={expired ? "EXPIRED" : h.status} />
                    {h.cancellation?.refundStatus && (
                      <RefundStatusBadge status={h.cancellation.refundStatus} />
                    )}
                  </div>
                  <strong className="booking-card__price">
                    {formatMoney(h.total.amount, h.total.currency)}
                  </strong>
                </div>

                <div className="booking-card__body">
                  <div>
                    <h2>{h.hotel.name}</h2>
                    <p className="muted-copy">
                      Reference:{" "}
                      <code>{h.reference ?? "Hold in progress"}</code> &bull;{" "}
                      {h.rooms.length} room(s) &bull; {h.nights} night(s) &bull;{" "}
                      {h.guests.adults} adult(s), {h.guests.children} child(ren)
                    </p>
                    <p className="muted-copy">
                      Check-in: <strong>{h.checkInDate}</strong> &bull;
                      Check-out: <strong>{h.checkOutDate}</strong>
                    </p>
                    {h.status === "CANCELLED" && h.cancellation && (
                      <p className="muted-copy">
                        Refund ({h.cancellation.refundPercentage}%):{" "}
                        <strong>
                          {formatMoney(
                            h.cancellation.refundAmount,
                            h.total.currency,
                          )}
                        </strong>
                      </p>
                    )}
                  </div>

                  {h.status === "PENDING_PAYMENT" && h.holdExpiresAt && (
                    <HoldCountdown holdExpiresAt={h.holdExpiresAt} />
                  )}
                </div>

                <div className="actions">
                  <Link
                    href={`/bookings/hotel/${item.id}`}
                    className="button button-small"
                  >
                    View details
                  </Link>
                  {h.status === "PENDING_PAYMENT" && !expired && (
                    <Link
                      href={`/checkout?type=HOTEL&bookingId=${item.id}`}
                      className="button button-small"
                    >
                      Complete checkout
                    </Link>
                  )}
                  {h.status === "CONFIRMED" && h.canCancel && (
                    <button
                      type="button"
                      className="danger-button"
                      onClick={() =>
                        setCancelTarget({ bookingType: "HOTEL", booking: h })
                      }
                    >
                      Cancel booking
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(flightPageCount > 1 || hotelPageCount > 1) && (
        <div className="pagination-stack">
          {typeFilter !== "HOTEL" && flightTotal > 10 && (
            <div>
              <span className="field-hint">
                Flight bookings ({flightTotal} total)
              </span>
              <Pagination
                page={flightPage}
                pageCount={flightPageCount}
                onChange={setFlightPage}
                disabled={loading}
              />
            </div>
          )}
          {isTraveler && typeFilter !== "FLIGHT" && hotelTotal > 10 && (
            <div>
              <span className="field-hint">
                Hotel bookings ({hotelTotal} total)
              </span>
              <Pagination
                page={hotelPage}
                pageCount={hotelPageCount}
                onChange={setHotelPage}
                disabled={loading}
              />
            </div>
          )}
        </div>
      )}

      {cancelTarget && (
        <CancelBookingDialog
          target={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onCancelled={(message) => {
            setCancelTarget(null);
            setToast(message);
            reloadBookings();
          }}
        />
      )}
    </div>
  );
}

export default function MyBookingsPage() {
  return (
    <div className="dusk-theme">
      <ProtectedRoute>
        <Suspense
          fallback={
            <div className="container page-space">
              <Skeleton />
            </div>
          }
        >
          <MyBookingsContent />
        </Suspense>
      </ProtectedRoute>
    </div>
  );
}
