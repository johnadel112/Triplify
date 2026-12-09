"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/budget-summary";
import {
  analyticsApi,
  FAVOURITE_ORDER,
  FLIGHT_BOOKING_ORDER,
  formatShare,
  HOTEL_BOOKING_ORDER,
  revenueByCurrency,
  sumCounts,
  toBars,
  type Analytics,
  type Bar,
} from "@/lib/analytics";
import { FAVOURITE_LABELS } from "@/lib/favourites";
import { Button, EmptyState, Notice, Skeleton, Table } from "@/components/ui";

const TILES: [keyof Analytics["totals"], string][] = [
  ["users", "Accounts"],
  ["flights", "Flights"],
  ["hotels", "Hotels"],
  ["itineraries", "Itineraries"],
  ["posts", "Blog posts"],
];

/** Admin analytics: all-time counts, booking statuses, favourites and revenue per currency. */
export default function AdminAnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    analyticsApi
      .get(controller.signal)
      .then((res) => {
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof ApiError ? err.message : "Analytics could not be loaded.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  const number = new Intl.NumberFormat("en-GB");

  return (
    <div className="analytics">
      <span className="section-kicker">ADMINISTRATION</span>
      <div className="analytics-heading">
        <div>
          <h1>Analytics</h1>
          <p className="lede">
            All-time platform totals
            {data ? ` as of ${new Date(data.asOf).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : ""}.
          </p>
        </div>
        <Button
          type="button"
          className="button-light"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setRevision((r) => r + 1);
          }}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </Button>
      </div>
      <Notice error>{error}</Notice>

      {!data ? (
        loading ? <Skeleton /> : null
      ) : (
        <>
          <section aria-labelledby="totals-title">
            <h2 id="totals-title" className="sr-only">
              Totals
            </h2>
            <dl className="stat-tiles">
              {TILES.map(([key, label]) => (
                <div className="stat-tile" key={key}>
                  <dt>{label}</dt>
                  <dd>{number.format(data.totals[key])}</dd>
                </div>
              ))}
            </dl>
          </section>

          <div className="analytics-grid">
            <BarPanel
              id="flight-bookings"
              title="Flight bookings by status"
              total={sumCounts(data.flightBookings)}
              bars={toBars(data.flightBookings, FLIGHT_BOOKING_ORDER)}
              empty="No flight bookings yet."
            />
            <BarPanel
              id="hotel-bookings"
              title="Hotel bookings by status"
              total={sumCounts(data.hotelBookings)}
              bars={toBars(data.hotelBookings, HOTEL_BOOKING_ORDER)}
              empty="No hotel bookings yet."
            />
            <BarPanel
              id="favourites"
              title="Favourites by type"
              total={sumCounts(data.favourites)}
              bars={toBars(data.favourites, FAVOURITE_ORDER, FAVOURITE_LABELS)}
              empty="No favourites saved yet."
            />
          </div>

          <section className="analytics-panel" aria-labelledby="revenue-title">
            <h2 id="revenue-title">Revenue by currency</h2>
            <p className="muted-copy">
              Succeeded payments minus succeeded refunds. Each currency is reported on its own and
              never added to another.
            </p>
            {data.revenue.length === 0 ? (
              <EmptyState>No payments yet.</EmptyState>
            ) : (
              <Table caption="Revenue per currency">
                <thead>
                  <tr>
                    <th scope="col">Currency</th>
                    <th scope="col" className="numeric">Paid</th>
                    <th scope="col" className="numeric">Refunded</th>
                    <th scope="col" className="numeric">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {revenueByCurrency(data.revenue).map((row) => (
                    <tr key={row.currency}>
                      <th scope="row">{row.currency}</th>
                      <td className="numeric">{formatMoney(row.paid, row.currency)}</td>
                      <td className="numeric">{formatMoney(row.refunded, row.currency)}</td>
                      <td className="numeric">
                        <strong>{formatMoney(row.net, row.currency)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** One series of counts as horizontal bars: name, bar and value per row, hover/focus for the share. */
function BarPanel({
  id,
  title,
  total,
  bars,
  empty,
}: {
  id: string;
  title: string;
  total: number;
  bars: Bar[];
  empty: string;
}) {
  return (
    <section className="analytics-panel" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="muted-copy">{new Intl.NumberFormat("en-GB").format(total)} in total</p>
      {total === 0 ? (
        <EmptyState>{empty}</EmptyState>
      ) : (
        <ul className="bar-list">
          {bars.map((bar) => (
            <li
              key={bar.key}
              tabIndex={0}
              aria-label={`${bar.label}: ${bar.count} (${formatShare(bar.share)})`}
              data-tooltip={`${bar.label}: ${bar.count} · ${formatShare(bar.share)} of total`}
            >
              <span className="bar-label">{bar.label}</span>
              <span className="bar-track" aria-hidden="true">
                {bar.count > 0 && (
                  <span className="bar-fill" style={{ width: `max(4px, ${bar.scale * 100}%)` }} />
                )}
              </span>
              <span className="bar-value" aria-hidden="true">
                {bar.count}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
