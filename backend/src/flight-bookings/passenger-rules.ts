/**
 * FLT-12(b): passenger types and fares.
 * - Adults (12+) and children (2-11) take a seat and pay the full cabin fare.
 * - Infants (under 2) sit on an adult's lap and pay 10% of the cabin fare.
 * - A booking needs at least one adult, and no more infants than adults.
 * Ages are taken on the date of the first departure.
 */
export type PassengerType = 'adult' | 'child' | 'infant';

export const INFANT_FARE_SHARE = 0.1;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Whole years between a date of birth and a date, both read in UTC. */
export function ageOn(dateOfBirth: Date, on: Date): number {
  let age = on.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    on.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (on.getUTCMonth() === dateOfBirth.getUTCMonth() && on.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function typeForAge(age: number): PassengerType {
  if (age >= 12) return 'adult';
  if (age >= 2) return 'child';
  return 'infant';
}

const LABEL: Record<PassengerType, string> = {
  adult: 'an adult (12 or older)',
  child: 'a child (2 to 11)',
  infant: 'an infant (under 2)',
};

export interface PassengerInput {
  type: PassengerType;
  dateOfBirth: string | Date;
  firstName?: string;
  lastName?: string;
}

/** The first rule a passenger list breaks, as a message for the traveler, or null. */
export function passengerProblem(passengers: PassengerInput[], departure: Date): string | null {
  for (const [i, p] of passengers.entries()) {
    const born = new Date(p.dateOfBirth);
    if (Number.isNaN(born.getTime())) return `Passenger ${i + 1} has an invalid date of birth`;
    if (born > departure) return `Passenger ${i + 1} is born after the departure date`;
    const expected = typeForAge(ageOn(born, departure));
    if (expected !== p.type) {
      const name = [p.firstName, p.lastName].filter(Boolean).join(' ') || `Passenger ${i + 1}`;
      return `${name} will be ${LABEL[expected]} on the departure date, not ${LABEL[p.type].replace(/ \(.*/, '')}`;
    }
  }
  const counts = countTypes(passengers);
  if (counts.adult < 1) return 'Each booking needs at least one adult passenger (12 or older)';
  if (counts.infant > counts.adult) return 'Each infant must travel with their own adult: add an adult or remove an infant';
  return null;
}

export function countTypes(passengers: { type: PassengerType | string }[]) {
  const counts = { adult: 0, child: 0, infant: 0 };
  for (const p of passengers) if (p.type in counts) counts[p.type as PassengerType] += 1;
  return counts;
}

export interface FareBreakdown {
  adults: number;
  children: number;
  infants: number;
  /** Per passenger. */
  adultFare: number;
  childFare: number;
  infantFare: number;
  /** All passengers' fares for this leg, without baggage. */
  fareTotal: number;
}

/** One leg's fares for these passengers at the cabin's seat price. */
export function fareBreakdown(seatPrice: number, passengers: { type: PassengerType | string }[]): FareBreakdown {
  const { adult, child, infant } = countTypes(passengers);
  const infantFare = round2(seatPrice * INFANT_FARE_SHARE);
  return {
    adults: adult,
    children: child,
    infants: infant,
    adultFare: seatPrice,
    childFare: seatPrice,
    infantFare,
    fareTotal: round2(seatPrice * (adult + child) + infantFare * infant),
  };
}
