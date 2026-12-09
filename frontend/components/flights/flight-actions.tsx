"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FavouriteButton } from "@/components/favourite-button";
import { formatCabinLabel } from "@/lib/bookings";
import { criteriaToQuery, parseCriteria, type FlightDetails } from "@/lib/flights";

/**
 * The interactive part of the flight page: links back to the search and to
 * booking keep the traveler's search (passengers, cabin) from the URL.
 */
export function FlightActions({ flight }: { flight: FlightDetails }) {
  const params = useSearchParams();
  const criteria = parseCriteria(new URLSearchParams(params.toString()));
  const backHref = criteria.origin ? `/flights?${criteriaToQuery(criteria)}` : "/flights";
  const bookHref = `/flights/book?${criteriaToQuery({
    ...criteria,
    origin: flight.departureAirport,
    destination: flight.arrivalAirport,
    date: flight.departureDate,
    returnDate: undefined,
    page: 1,
    sortBy: "price",
    minPrice: undefined,
    maxPrice: undefined,
  })}&out=${flight._id}`;
  const searchedCabin = flight.cabinDetails.find((c) => c.cabinClass === criteria.cabinClass);

  return (
    <div className="actions">
      <FavouriteButton type="FLIGHT" targetId={flight._id} title={`Flight ${flight.flightNumber}`} />
      <Link href={backHref} className="button button-light">
        Back to results
      </Link>
      {searchedCabin && searchedCabin.seatsRemaining >= criteria.adults + criteria.children ? (
        <Link href={bookHref} className="button">
          Book {formatCabinLabel(criteria.cabinClass)}
        </Link>
      ) : (
        <span className="field-hint">
          {searchedCabin
            ? `Only ${searchedCabin.seatsRemaining} ${formatCabinLabel(criteria.cabinClass)} seats left.`
            : `${formatCabinLabel(criteria.cabinClass)} is not sold on this flight.`}
        </span>
      )}
    </div>
  );
}
