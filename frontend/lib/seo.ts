/**
 * Titles and descriptions for public pages. Search pages describe the search
 * in the URL so shared links and browser tabs read well; values are clipped
 * and only well-formed criteria are used.
 */
import { parseCriteria } from "./flights";

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

export function toSearchParams(record: SearchParamsRecord): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === "string") params.set(key, first);
  }
  return params;
}

const clip = (value: string, max: number) => value.trim().replace(/\s+/g, " ").slice(0, max);
const titleCase = (value: string) => value.replace(/\b\w/g, (c) => c.toUpperCase());

export interface PageMeta {
  title: string;
  description: string;
}

export function flightSearchMeta(record: SearchParamsRecord): PageMeta {
  const c = parseCriteria(toSearchParams(record));
  if (!c.origin || !c.destination)
    return {
      title: "Search flights",
      description: "Compare non-stop flights by price, duration and departure time, then book seats and baggage.",
    };
  const route = `${c.origin} to ${c.destination}`;
  const when = c.date ? ` on ${c.date}${c.returnDate ? `, returning ${c.returnDate}` : ""}` : "";
  return {
    title: `Flights ${route}${c.date ? ` · ${c.date}` : ""}`,
    description: `${c.returnDate ? "Round-trip" : "One-way"} flights from ${route}${when}. Compare prices, times and seats left.`,
  };
}

export function hotelSearchMeta(record: SearchParamsRecord): PageMeta {
  const params = toSearchParams(record);
  const city = clip(params.get("city") ?? "", 60);
  const country = clip(params.get("country") ?? "", 40);
  const place = titleCase([city, country].filter(Boolean).join(", "));
  const checkIn = params.get("checkInDate") ?? "";
  const dates = /^\d{4}-\d{2}-\d{2}$/.test(checkIn) ? ` from ${checkIn}` : "";
  if (!place)
    return {
      title: "Search hotels",
      description: "Find hotels by city, dates, guests, price, star rating and amenities.",
    };
  return {
    title: `Hotels in ${place}`,
    description: `Hotels in ${place}${dates}: compare rooms, prices, star ratings and guest reviews.`,
  };
}

export const itinerarySearchMeta: PageMeta = {
  title: "Public itineraries",
  description: "Browse day-by-day trips shared by travelers, then clone one to plan your own.",
};
