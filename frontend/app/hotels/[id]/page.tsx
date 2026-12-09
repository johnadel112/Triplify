import { notFound } from "next/navigation";
import { HotelDetailsClient } from "@/components/hotels/hotel-details";
import { getHotelDetails, OBJECT_ID, PublicApiError } from "@/lib/public-server";

// ISR: the hotel's description, photos, amenities and policies are fetched on
// the server and cached for five minutes. Room availability, prices for the
// chosen dates and reviews are loaded live in the browser.
export const revalidate = 300;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ id: string }> };

async function load(params: Props["params"]) {
  const { id } = await params;
  if (!OBJECT_ID.test(id)) notFound();
  try {
    return { id, hotel: await getHotelDetails(id) };
  } catch (e) {
    if (e instanceof PublicApiError && e.status === 404) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props) {
  const { hotel } = await load(params);
  const title = `${hotel.name}, ${hotel.city}`;
  const intro = hotel.description?.trim() || `${hotel.starClass}-star hotel at ${hotel.address}.`;
  const description = `${intro} Check rooms, prices and guest reviews.`.slice(0, 160);
  return { title, description, openGraph: { title, description } };
}

export default async function HotelDetailsPage({ params }: Props) {
  const { id, hotel } = await load(params);
  return <HotelDetailsClient hotelId={id} initialHotel={hotel} />;
}
