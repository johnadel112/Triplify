import type { Metadata } from "next";
import { ItinerarySearch } from "@/components/itineraries/itinerary-search";
import { itinerarySearchMeta } from "@/lib/seo";

// Dynamic: the search runs in the browser against live public itineraries.
export const dynamic = "force-dynamic";

export const metadata: Metadata = itinerarySearchMeta;

export default function PublicItinerariesPage() {
  return <ItinerarySearch />;
}
