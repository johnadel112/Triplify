import type { Metadata } from "next";
import { FlightSearch } from "@/components/flights/flight-search";
import { flightSearchMeta, type SearchParamsRecord } from "@/lib/seo";

// Dynamic: results depend on the query string and on live seat counts.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}): Promise<Metadata> {
  return flightSearchMeta(await searchParams);
}

export default function FlightsPage() {
  return <FlightSearch />;
}
