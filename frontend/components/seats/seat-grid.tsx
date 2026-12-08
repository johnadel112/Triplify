"use client";

import { useMemo, useRef, useState } from "react";
import { seatPosition, type Seat, type SeatMap } from "@/lib/seats/types";

function priceLabel(seat: Seat) {
  if (seat.price === null) return "";
  if (seat.price === 0) return "free";
  return new Intl.NumberFormat("en", { style: "currency", currency: seat.currency, maximumFractionDigits: 0 }).format(seat.price);
}

/** "Seat 12A, window, available, €18" plus the flags that matter when choosing. */
export function seatAriaLabel(seat: Seat, map: SeatMap, selected: boolean, recommended: boolean) {
  const parts = [`Seat ${seat.id}`, seatPosition(map.layout, seat.letter)];
  if (seat.flags.noWindow) parts.push("no window");
  if (seat.flags.exitRow) parts.push("exit row");
  else if (seat.flags.extraLegroom) parts.push("extra legroom");
  parts.push(selected ? "selected" : seat.available ? "available" : "taken");
  const price = priceLabel(seat);
  if (price && seat.available) parts.push(price);
  if (recommended && seat.available) parts.push("recommended for the view");
  return parts.join(", ");
}

/**
 * FLT-28: the seat picker itself. A keyboard-navigable grid (arrow keys, Home/End, Enter/Space),
 * one button per seat, with aisles drawn between column groups.
 */
export function SeatGrid({
  map,
  selected,
  recommended,
  disabled,
  onToggle,
  onFocusSeat,
}: {
  map: SeatMap;
  selected: string[];
  recommended: Set<string>;
  disabled?: boolean;
  onToggle(seat: Seat): void;
  onFocusSeat(seat: Seat | null): void;
}) {
  const { layout } = map;
  const byId = useMemo(() => new Map(map.seats.map((s) => [s.id, s])), [map.seats]);
  const [active, setActive] = useState(() => {
    const first = selected[0] ?? map.seats.find((s) => s.available)?.id ?? map.seats[0]?.id ?? "";
    return first;
  });
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const position = (id: string) => {
    const seat = byId.get(id);
    return seat ? { r: layout.rows.indexOf(seat.row), c: layout.columns.indexOf(seat.letter) } : { r: 0, c: 0 };
  };

  function move(event: React.KeyboardEvent, id: string) {
    const { r, c } = position(id);
    const moves: Record<string, [number, number]> = {
      ArrowUp: [r - 1, c],
      ArrowDown: [r + 1, c],
      ArrowLeft: [r, c - 1],
      ArrowRight: [r, c + 1],
      Home: [r, 0],
      End: [r, layout.columns.length - 1],
      PageUp: [Math.max(0, r - 5), c],
      PageDown: [Math.min(layout.rows.length - 1, r + 5), c],
    };
    const target = moves[event.key];
    if (!target) return;
    event.preventDefault();
    const row = layout.rows[Math.min(layout.rows.length - 1, Math.max(0, target[0]))];
    const letter = layout.columns[Math.min(layout.columns.length - 1, Math.max(0, target[1]))];
    const next = byId.get(`${row}${letter}`);
    if (!next) return;
    setActive(next.id);
    refs.current.get(next.id)?.focus();
  }

  const selectedSet = new Set(selected);
  return (
    <div className="seat-grid-wrap">
      <div
        className="seat-grid"
        role="grid"
        aria-label={`${layout.aircraft} seat map, ${layout.rows.length} rows. Use the arrow keys to move and Enter to choose.`}
        aria-disabled={disabled || undefined}
        style={{ ["--seat-cols" as string]: layout.columns.length + layout.aisleAfter.length }}
      >
        <div role="row" className="seat-row seat-row-head">
          <span role="columnheader" className="seat-rownum" aria-hidden="true" />
          {layout.columns.map((letter, i) => (
            <SeatColumnHeader key={letter} letter={letter} aisle={layout.aisleAfter.includes(i)} />
          ))}
        </div>
        {layout.rows.map((row) => (
          <div role="row" key={row} className="seat-row" aria-label={`Row ${row}`}>
            <span role="rowheader" className="seat-rownum">
              {row}
            </span>
            {layout.columns.map((letter, i) => {
              const seat = byId.get(`${row}${letter}`);
              const aisle = layout.aisleAfter.includes(i);
              if (!seat)
                return (
                  <SeatCellGap key={letter} aisle={aisle} />
                );
              const isSelected = selectedSet.has(seat.id);
              const isRecommended = recommended.has(seat.id);
              return (
                <span role="gridcell" key={letter} className={`seat-cell${aisle ? " before-aisle" : ""}`}>
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) refs.current.set(seat.id, el);
                      else refs.current.delete(seat.id);
                    }}
                    className={[
                      "seat",
                      seat.available ? "is-available" : "is-taken",
                      isSelected ? "is-selected" : "",
                      isRecommended && seat.available ? "is-recommended" : "",
                      seat.flags.exitRow ? "is-exit" : "",
                      seat.flags.extraLegroom ? "is-legroom" : "",
                      seat.flags.noWindow ? "is-nowindow" : "",
                    ].join(" ")}
                    tabIndex={seat.id === active ? 0 : -1}
                    aria-label={seatAriaLabel(seat, map, isSelected, isRecommended)}
                    aria-pressed={isSelected}
                    aria-disabled={!seat.available || disabled || undefined}
                    onKeyDown={(e) => move(e, seat.id)}
                    onFocus={() => {
                      setActive(seat.id);
                      onFocusSeat(seat);
                    }}
                    onMouseEnter={() => onFocusSeat(seat)}
                    onClick={() => {
                      if (seat.available && !disabled) onToggle(seat);
                    }}
                  >
                    <span aria-hidden="true">{seat.letter}</span>
                    {isRecommended && seat.available && !isSelected && <span className="seat-badge" aria-hidden="true">☀</span>}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <ul className="seat-legend" aria-label="Seat map legend">
        <li><span className="seat is-available" aria-hidden="true" /> Available</li>
        <li><span className="seat is-selected" aria-hidden="true" /> Selected</li>
        <li><span className="seat is-taken" aria-hidden="true" /> Taken</li>
        <li><span className="seat is-available is-recommended" aria-hidden="true"><span className="seat-badge">☀</span></span> Best side for the view</li>
        <li><span className="seat is-available is-legroom" aria-hidden="true" /> Extra legroom / exit row</li>
        <li><span className="seat is-available is-nowindow" aria-hidden="true" /> Window seat without a window</li>
      </ul>
    </div>
  );
}

function SeatColumnHeader({ letter, aisle }: { letter: string; aisle: boolean }) {
  return (
    <span role="columnheader" className={`seat-colhead${aisle ? " before-aisle" : ""}`}>
      {letter}
    </span>
  );
}

function SeatCellGap({ aisle }: { aisle: boolean }) {
  return <span role="gridcell" className={`seat-cell seat-gap${aisle ? " before-aisle" : ""}`} aria-hidden="true" />;
}
