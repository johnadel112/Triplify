import "server-only";
import { cache } from "react";
import { backendUrl } from "./backend-url";
import type { FlightDetails } from "./flights";
import type { HotelDetails } from "./hotels";
import type { Itinerary } from "./itineraries";

/**
 * Server-side reads of public (unauthenticated) backend data for server
 * components. `revalidate` caches the response in the Next data cache for
 * that many seconds (ISR); `false` fetches fresh on every request.
 */
export class PublicApiError extends Error {
  constructor(public status: number) {
    super(status === 404 ? "Content not found." : "Unable to load this page. Please try again.");
  }
}

export async function publicFetch<T>(path: string, revalidate: number | false): Promise<T> {
  const response = await fetch(`${backendUrl()}/api${path}`, {
    ...(revalidate === false ? { cache: "no-store" as const } : { next: { revalidate } }),
    signal: AbortSignal.timeout(20000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new PublicApiError(response.status);
  return response.json() as Promise<T>;
}

export const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** Revalidation windows, in seconds; listed in docs/RENDERING.md. */
export const REVALIDATE = { blog: 60, itinerary: 60, hotel: 300 } as const;

// cache() lets generateMetadata and the page share one request per render.
export const getPublicItinerary = cache((id: string) =>
  publicFetch<Itinerary>(`/itineraries/public/${encodeURIComponent(id)}`, REVALIDATE.itinerary),
);
export const getHotelDetails = cache((id: string) =>
  publicFetch<HotelDetails>(`/hotels/${encodeURIComponent(id)}`, REVALIDATE.hotel),
);
export const getFlightDetails = cache((id: string) =>
  publicFetch<FlightDetails>(`/flights/${encodeURIComponent(id)}`, false),
);
