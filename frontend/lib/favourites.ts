/**
 * Favourites (bonus): travelers save public hotels, flights, itineraries and
 * blog posts. The server has no "is this saved?" lookup, so the heart pages
 * through GET /favourites; targets that are no longer public come back null.
 */
import { apiRequest, jsonBody } from "./api";

export type FavouriteType = "HOTEL" | "FLIGHT" | "ITINERARY" | "BLOG_POST";

export interface Favourite {
  id: string;
  type: FavouriteType;
  target: { id: string; title: string } | null;
}

export interface FavouritesPage {
  items: Favourite[];
  total: number;
  page: number;
  pageCount: number;
}

export const FAVOURITE_LABELS: Record<FavouriteType, string> = {
  HOTEL: "Hotel",
  FLIGHT: "Flight",
  ITINERARY: "Itinerary",
  BLOG_POST: "Story",
};

/** Where a saved item lives on the site. */
export function favouriteHref(type: FavouriteType, targetId: string): string {
  const id = encodeURIComponent(targetId);
  switch (type) {
    case "HOTEL":
      return `/hotels/${id}`;
    case "FLIGHT":
      return `/flights/${id}`;
    case "ITINERARY":
      return `/itineraries/${id}`;
    case "BLOG_POST":
      return `/blog/${id}`;
  }
}

/** The favourite for this target on one page, if any. */
export function matchFavourite(items: Favourite[], type: FavouriteType, targetId: string) {
  return items.find((f) => f.type === type && f.target?.id === targetId) ?? null;
}

export const favouritesApi = {
  list: (page = 1, signal?: AbortSignal) =>
    apiRequest<FavouritesPage>(`/favourites?page=${page}`, { signal }),
  add: (type: FavouriteType, targetId: string) =>
    apiRequest<{ success: boolean }>("/favourites", { method: "POST", ...jsonBody({ type, targetId }) }),
  remove: (favouriteId: string) =>
    apiRequest<{ success: boolean }>(`/favourites/${encodeURIComponent(favouriteId)}`, {
      method: "DELETE",
    }),
};

/** Scans the traveler's favourites (newest first) for this target. */
export async function findFavourite(
  type: FavouriteType,
  targetId: string,
  list: (page: number, signal?: AbortSignal) => Promise<FavouritesPage> = favouritesApi.list,
  signal?: AbortSignal,
  maxPages = 50,
): Promise<Favourite | null> {
  for (let page = 1; page <= maxPages; page += 1) {
    const res = await list(page, signal);
    const found = matchFavourite(res.items, type, targetId);
    if (found) return found;
    if (page >= res.pageCount) return null;
  }
  return null;
}
