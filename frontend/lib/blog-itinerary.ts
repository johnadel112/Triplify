/** BLG-13: a story can link one of its author's public itineraries. */
import { apiRequest, jsonBody } from "./api";
import { itinerariesApi, type Itinerary } from "./itineraries";

/** Only public, visible itineraries can be linked; the server enforces the same rule. */
export function linkableItineraries(items: Itinerary[]): Itinerary[] {
  return items
    .filter((i) => i.isPublic && !i.hidden)
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Every page of the author's own itineraries, up to `maxPages`. */
export async function loadAllMyItineraries(signal?: AbortSignal, maxPages = 10): Promise<Itinerary[]> {
  const first = await itinerariesApi.listMine(1, signal);
  const items = [...first.items];
  for (let page = 2; page <= Math.min(first.pageCount, maxPages); page += 1)
    items.push(...(await itinerariesApi.listMine(page, signal)).items);
  return items;
}

const path = (postId: string) => `/blog/posts/${encodeURIComponent(postId)}/itinerary`;

export const blogItineraryApi = {
  link: (postId: string, itineraryId: string) =>
    apiRequest<{ success: boolean }>(path(postId), { method: "PUT", ...jsonBody({ itineraryId }) }),
  unlink: (postId: string) => apiRequest<{ success: boolean }>(path(postId), { method: "DELETE" }),
};
