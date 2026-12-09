"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { CabinClass, Flight } from "@/lib/moderators";
import {
  generateSeatLabels,
  nextFreeRow,
  parseSeatList,
  seatMapApi,
  seatMapProblems,
  seatRows,
} from "@/lib/seat-map-editor";
import { FormField } from "@/components/form-field";
import { Badge, Button, Notice, Textarea } from "@/components/ui";

const CABIN_ORDER: CabinClass[] = ["first", "business", "premiumEconomy", "economy"];
const DEFAULT_LETTERS: Record<string, string> = {
  first: "AF",
  business: "ACDF",
  premiumEconomy: "ABCDEF",
  economy: "ABCDEF",
};

function cabinLabel(cabin: string) {
  return cabin === "premiumEconomy" ? "Premium Economy" : cabin.charAt(0).toUpperCase() + cabin.slice(1);
}

/** FLT-28: one seat map per cabin, editable until the first seat is held or booked. */
export function SeatMapEditor({
  flight,
  hasBookings,
  onSaved,
}: {
  flight: Flight;
  hasBookings: boolean;
  onSaved: (cabin: string, seats: string[]) => void;
}) {
  const maps = flight.seatMaps ?? {};
  const cabins = CABIN_ORDER.filter((c) => flight.cabins?.[c]);
  const locked = flight.status !== "SCHEDULED" || hasBookings;

  return (
    <div className="seat-map-editor">
      <h2>Seat maps</h2>
      <p className="muted-copy">
        Publish the seat labels for each cabin so travelers can pick seats. A map needs one label
        per seat in the cabin, and cabins cannot share labels. Maps lock once any seat is held or
        booked, and cabin capacity cannot change after a map is published.
      </p>
      {locked && (
        <Notice>
          {flight.status !== "SCHEDULED"
            ? "Seat maps cannot change on a cancelled flight."
            : "This flight has bookings, so its seat maps can no longer change."}
        </Notice>
      )}
      <div className="seat-map-cabins">
        {cabins.map((cabin) => (
          <CabinSeatMap
            key={cabin}
            flightId={flight._id}
            cabin={cabin}
            capacity={flight.cabins[cabin]!.seatCount}
            current={maps[cabin] ?? []}
            others={Object.fromEntries(
              Object.entries(maps)
                .filter(([name]) => name !== cabin)
                .map(([name, seats]) => [cabinLabel(name), seats]),
            )}
            locked={locked}
            onSaved={(seats) => onSaved(cabin, seats)}
          />
        ))}
      </div>
    </div>
  );
}

function CabinSeatMap({
  flightId,
  cabin,
  capacity,
  current,
  others,
  locked,
  onSaved,
}: {
  flightId: string;
  cabin: string;
  capacity: number;
  current: string[];
  others: Record<string, string[]>;
  locked: boolean;
  onSaved: (seats: string[]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [firstRow, setFirstRow] = useState(String(nextFreeRow(others)));
  const [letters, setLetters] = useState(DEFAULT_LETTERS[cabin] ?? "ABCDEF");
  const [text, setText] = useState(current.join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const seats = parseSeatList(text);
  const problems = editing ? seatMapProblems(seats, capacity, others) : [];
  const rows = seatRows(editing ? seats : current);

  function generate() {
    setText(generateSeatLabels(Number(firstRow) || 1, letters, capacity).join(", "));
  }

  async function save() {
    if (saving || problems.length) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await seatMapApi.save(flightId, cabin, seats);
      onSaved(saved.seats);
      setEditing(false);
      setNotice(`${cabinLabel(cabin)} seat map saved.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The seat map could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="seat-map-cabin" aria-labelledby={`seat-map-${cabin}`}>
      <header>
        <h3 id={`seat-map-${cabin}`}>{cabinLabel(cabin)}</h3>
        <Badge>{current.length ? `${current.length} seats mapped` : "No seat map"}</Badge>
      </header>
      <p className="muted-copy">Capacity: {capacity} seats</p>
      <Notice>{notice}</Notice>
      <Notice error>{error}</Notice>

      {editing ? (
        <>
          <div className="seat-map-generate">
            <FormField
              label="First row"
              name={`${cabin}-first-row`}
              type="number"
              min="1"
              max="999"
              value={firstRow}
              onChange={(e) => setFirstRow(e.target.value)}
            />
            <FormField
              label="Seat letters"
              name={`${cabin}-letters`}
              value={letters}
              onChange={(e) => setLetters(e.target.value.toUpperCase())}
              hint="Left to right, e.g. ABCDEF"
            />
            <Button type="button" onClick={generate}>
              Generate {capacity} seats
            </Button>
          </div>
          <Textarea
              label="Seat labels"
              name={`${cabin}-seats`}
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-describedby={`${cabin}-seat-problems`}
            />
          <ul id={`${cabin}-seat-problems`} className="seat-map-problems" aria-live="polite">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      ) : null}

      {rows.length > 0 && (
        <div className="seat-map-preview" aria-label={`${cabinLabel(cabin)} seat preview`}>
          {rows.slice(0, 60).map((row) => (
            <div key={row.row} className="seat-map-row">
              <span className="seat-map-row-number">{row.row}</span>
              {row.seats.map((seat, i) => (
                <span key={`${seat}-${i}`} className="seat-map-seat" title={seat}>
                  {seat.slice(-1)}
                </span>
              ))}
            </div>
          ))}
          {rows.length > 60 && <p className="muted-copy">…and {rows.length - 60} more rows</p>}
        </div>
      )}

      <div className="seat-map-actions">
        {editing ? (
          <>
            <Button type="button" onClick={save} disabled={saving || problems.length > 0}>
              {saving ? "Saving…" : "Save seat map"}
            </Button>
            <button
              type="button"
              className="button button-light"
              onClick={() => {
                setEditing(false);
                setText(current.join(", "));
                setError("");
              }}
            >
              Cancel
            </button>
          </>
        ) : (
          <Button
            type="button"
            disabled={locked}
            onClick={() => {
              // Other cabins may have been saved since this one rendered: start after their rows.
              const start = current.length ? Number(firstRow) || 1 : nextFreeRow(others);
              setFirstRow(String(start));
              setEditing(true);
              setNotice("");
              if (!current.length) setText(generateSeatLabels(start, letters, capacity).join(", "));
            }}
          >
            {current.length ? "Edit seat map" : "Create seat map"}
          </Button>
        )}
      </div>
    </section>
  );
}
