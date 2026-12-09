import type { Metadata } from "next";
import { HotelSearch } from "@/components/hotels/hotel-search";
import { hotelSearchMeta, type SearchParamsRecord } from "@/lib/seo";

// Dynamic: results depend on the query string and on live availability.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}): Promise<Metadata> {
  return hotelSearchMeta(await searchParams);
}

export default function HotelsPage() {
  return <HotelSearch />;
}
