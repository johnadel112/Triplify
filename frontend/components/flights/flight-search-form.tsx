"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { FormField } from "@/components/form-field";
import { Notice, Select } from "@/components/ui";
import {
  CABIN_CLASSES,
  criteriaToQuery,
  validateCriteria,
  type Airport,
  type CabinClass,
  type FlightSearchCriteria,
} from "@/lib/flights";
import { formatCabinLabel } from "@/lib/bookings";

/** FLT-11/FLT-12: one-way or round-trip search; submitting writes the criteria to the URL. */
export function FlightSearchForm({
  initial,
  airports,
  airportsError,
}: {
  initial: FlightSearchCriteria;
  airports: Airport[];
  airportsError?: string;
}) {
  const router = useRouter();
  const tripId = useId();
  const [roundTrip, setRoundTrip] = useState(initial.returnDate !== undefined);
  const [origin, setOrigin] = useState(initial.origin);
  const [destination, setDestination] = useState(initial.destination);
  const [date, setDate] = useState(initial.date);
  const [returnDate, setReturnDate] = useState(initial.returnDate ?? "");
  const [cabinClass, setCabinClass] = useState<CabinClass>(initial.cabinClass);
  const [adults, setAdults] = useState(initial.adults);
  const [children, setChildren] = useState(initial.children);
  const [infants, setInfants] = useState(initial.infants);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const today = new Date().toISOString().slice(0, 10);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const criteria: FlightSearchCriteria = {
      ...initial,
      origin,
      destination,
      date,
      returnDate: roundTrip ? returnDate : undefined,
      cabinClass,
      adults,
      children,
      infants,
      page: 1,
    };
    const found = validateCriteria(criteria);
    setErrors(found);
    if (Object.keys(found).length) return;
    router.push(`/flights?${criteriaToQuery(criteria)}`);
  }

  function swap() {
    setOrigin(destination);
    setDestination(origin);
  }

  const airportOption = (a: Airport) => (
    <option key={a.iataCode} value={a.iataCode}>
      {a.iataCode} · {a.name}
    </option>
  );

  return (
    <form className="flight-search card-panel" onSubmit={submit} noValidate aria-label="Search flights">
      <fieldset className="flight-trip-type">
        <legend className="sr-only">Trip type</legend>
        {(["one-way", "round-trip"] as const).map((value) => (
          <label key={value} className="flight-trip-option" htmlFor={`${tripId}-${value}`}>
            <input
              id={`${tripId}-${value}`}
              type="radio"
              name={`${tripId}-trip`}
              value={value}
              aria-label={value === "one-way" ? "One way" : "Round trip"}
              checked={roundTrip === (value === "round-trip")}
              onChange={() => setRoundTrip(value === "round-trip")}
            />
            <span aria-hidden="true">{value === "one-way" ? "One way" : "Round trip"}</span>
          </label>
        ))}
      </fieldset>

      <Notice error>{airportsError}</Notice>

      <div className="flight-search-grid">
        <div className="flight-route">
          <div>
            <Select
              label="From"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              aria-invalid={Boolean(errors.origin)}
              required
            >
              <option value="">Departure airport</option>
              {airports.map(airportOption)}
            </Select>
            {errors.origin && <span role="alert" className="field-error">{errors.origin}</span>}
          </div>
          <button type="button" className="flight-swap" onClick={swap} aria-label="Swap departure and arrival airports">
            ⇄
          </button>
          <div>
            <Select
              label="To"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              aria-invalid={Boolean(errors.destination)}
              required
            >
              <option value="">Arrival airport</option>
              {airports.map(airportOption)}
            </Select>
            {errors.destination && <span role="alert" className="field-error">{errors.destination}</span>}
          </div>
        </div>

        <FormField
          label="Departure date"
          type="date"
          min={today}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={errors.date}
          hint="Local date at the departure airport"
          required
        />
        {roundTrip && (
          <FormField
            label="Return date"
            type="date"
            min={date || today}
            value={returnDate}
            onChange={(e) => setReturnDate(e.target.value)}
            error={errors.returnDate}
            required
          />
        )}
        <Select
          label="Cabin class"
          value={cabinClass}
          onChange={(e) => setCabinClass(e.target.value as CabinClass)}
        >
          {CABIN_CLASSES.map((cabin) => (
            <option key={cabin} value={cabin}>
              {formatCabinLabel(cabin)}
            </option>
          ))}
        </Select>
      </div>

      <fieldset className="flight-passengers">
        <legend>Passengers</legend>
        <Counter label="Adults" hint="12+ years" value={adults} min={1} max={9} onChange={setAdults} />
        <Counter label="Children" hint="2–11 years" value={children} min={0} max={8} onChange={setChildren} />
        <Counter label="Infants" hint="Under 2, on a lap" value={infants} min={0} max={9} onChange={setInfants} />
      </fieldset>
      {errors.passengers && <p role="alert" className="field-error">{errors.passengers}</p>}

      <div className="actions">
        <button className="button" type="submit">
          Search flights
        </button>
      </div>
    </form>
  );
}

function Counter({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  onChange(value: number): void;
}) {
  const id = useId();
  return (
    <div className="flight-counter">
      <label htmlFor={id}>
        {label}
        <span className="field-hint">{hint}</span>
      </label>
      <div className="flight-counter-controls">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isInteger(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
        />
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  );
}
