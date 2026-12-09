/**
 * Admin analytics (bonus): all-time platform counts, booking statuses,
 * favourites by type and revenue per currency. Amounts in different
 * currencies are never added together.
 */
import { apiRequest } from "./api";

export interface CountRow {
  _id: string | null;
  count: number;
}

export interface RevenueRow {
  currency: string;
  paid: number;
  refunded: number;
  net: number;
}

export interface Analytics {
  asOf: string;
  period: string;
  totals: { users: number; flights: number; hotels: number; posts: number; itineraries: number };
  flightBookings: CountRow[];
  hotelBookings: CountRow[];
  favourites: CountRow[];
  revenue: RevenueRow[];
}

export interface Bar {
  key: string;
  label: string;
  count: number;
  /** Share of the largest bar, 0–1, for the bar length. */
  scale: number;
  /** Share of the whole, 0–1, for the tooltip. */
  share: number;
}

/** "PENDING_PAYMENT" → "Pending payment". */
export function humanize(key: string | null): string {
  if (!key) return "Unknown";
  const words = key.toLowerCase().replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Bars in a fixed order when one is given (so a category keeps its place
 * between refreshes), then any unexpected keys by count. Zero-count known
 * keys are kept so the reader sees "0" rather than a missing row.
 */
export function toBars(rows: CountRow[], order: string[] = [], labels: Record<string, string> = {}): Bar[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = row._id ?? "UNKNOWN";
    counts.set(key, (counts.get(key) ?? 0) + row.count);
  }
  const extra = [...counts.keys()]
    .filter((k) => !order.includes(k))
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  const keys = [...order, ...extra];
  const total = keys.reduce((sum, k) => sum + (counts.get(k) ?? 0), 0);
  const max = Math.max(0, ...keys.map((k) => counts.get(k) ?? 0));
  return keys.map((key) => {
    const count = counts.get(key) ?? 0;
    return {
      key,
      label: labels[key] ?? humanize(key),
      count,
      scale: max ? count / max : 0,
      share: total ? count / total : 0,
    };
  });
}

export function sumCounts(rows: CountRow[]): number {
  return rows.reduce((sum, r) => sum + r.count, 0);
}

/** Revenue rows sorted by currency code; one row per currency, never combined. */
export function revenueByCurrency(rows: RevenueRow[]): RevenueRow[] {
  return [...rows].sort((a, b) => a.currency.localeCompare(b.currency));
}

export function formatShare(share: number): string {
  if (share <= 0) return "0%";
  if (share < 0.01) return "<1%";
  return `${Math.round(share * 100)}%`;
}

export const FLIGHT_BOOKING_ORDER = ["DRAFT", "PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"];
export const HOTEL_BOOKING_ORDER = ["PENDING_PAYMENT", "CONFIRMED", "COMPLETED", "CANCELLED", "EXPIRED"];
export const FAVOURITE_ORDER = ["HOTEL", "FLIGHT", "ITINERARY", "BLOG_POST"];

export const analyticsApi = {
  get: (signal?: AbortSignal) => apiRequest<Analytics>("/admin/analytics", { signal }),
};
