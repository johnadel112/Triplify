"use client";

import { useId, useMemo, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { SeatGrid, seatAriaLabel } from "./seat-grid";
import { PanoramaViewer, type PanoMarker } from "../panorama-viewer";
import { clampStand, photoColumns, photoSeatSpots, standAtFor } from "@/lib/seats/cabin-photo";
import { adviseWindow, recommendedSeats, sampleAt } from "@/lib/seats/advisor";
import { seatPosition, type RouteInfo, type Seat, type SeatMap } from "@/lib/seats/types";

// Three.js only loads when someone opens the preview, and never on the server.
const CabinXray = dynamic(() => import("./cabin-xray"), {
  ssr: false,
  loading: () => <p className="cabin-loading" role="status">Loading the cabin preview…</p>,
});

/*
 * Picking seats in a real cabin: a 360° photograph of an economy cabin
 * (ANA's first Boeing 787, 3-3-3), with the flight's seats pinned to the
 * seats in the picture (lib/seats/cabin-photo.ts). It is a comparable
 * cabin, not this aircraft, and says so.
 */
const CABIN_PHOTO = {
  src: "/panoramas/cabin-787.jpg",
  poster: "/images/cabin-787-poster.jpg",
  credit: "Masakazu Matsumoto",
  licence: "CC BY 2.0",
  licenceUrl: "https://creativecommons.org/licenses/by/2.0/",
  source: "https://commons.wikimedia.org/wiki/File:ANA_Boeing_787-8_Dreamliner_cabin_panorama.jpg",
};

let webglSupport: boolean | null = null;
function hasWebGL() {
  if (webglSupport === null) {
    try {
      const canvas = document.createElement("canvas");
      webglSupport = Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

type Capability = "full" | "reduced-motion" | "no-webgl" | "low-end";

function readCapability(): Capability {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced-motion";
  if (!hasWebGL()) return "no-webgl";
  const nav = navigator as Navigator & { deviceMemory?: number };
  if ((nav.hardwareConcurrency && nav.hardwareConcurrency <= 2) || (nav.deviceMemory && nav.deviceMemory <= 2)) return "low-end";
  return "full";
}

function subscribeMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/** Whether the 3D preview may run here; the server and first paint assume it may not. */
function useCapability(): Capability | "unknown" {
  return useSyncExternalStore(subscribeMotion, readCapability, () => "unknown" as const);
}

const FALLBACK_NOTE: Record<Exclude<Capability, "full">, string> = {
  "reduced-motion": "The 3D preview is off because your device asks for reduced motion.",
  "no-webgl": "The 3D preview needs WebGL, which this browser does not provide.",
  "low-end": "The 3D preview is off on this device to keep things fast.",
};

export function SeatPicker({
  map,
  route,
  required,
  selected,
  onChange,
  disabled,
  caption,
}: {
  map: SeatMap;
  /** Route and time for the window advisor; without it the advisor is hidden. */
  route: RouteInfo | null;
  /** How many seats to choose (one per seated passenger). */
  required: number;
  selected: string[];
  onChange(seats: string[]): void;
  disabled?: boolean;
  caption?: string;
}) {
  const sliderId = useId();
  const capability = useCapability();
  const [focusSeat, setFocusSeat] = useState<Seat | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [viewMode, setViewMode] = useState<"photo" | "sun">("photo");
  // Where you stand in the photographed aisle (an index into the rows): the
  // seats in the picture are labelled with the rows around it.
  const [stand, setStand] = useState<number | null>(null);
  const advice = useMemo(() => (route ? adviseWindow(route) : null), [route]);
  const recommended = useMemo(
    () => recommendedSeats(map.seats, map.layout, advice?.side ?? null),
    [map, advice],
  );
  // The light in the preview: default to the advisor's key moment, else mid-flight.
  const keyMinute = advice?.events[0]?.minute ?? (route ? route.durationMinutes / 2 : 0);
  const [minute, setMinute] = useState<number | null>(null);
  const progressMinute = minute ?? keyMinute;
  const sample = route ? sampleAt(route, progressMinute) : null;
  const sun = sample ? { relative: sample.relative, altitude: sample.sunAltitude } : { relative: -70, altitude: 18 };

  function toggle(seat: Seat) {
    setFocusSeat(seat);
    if (selected.includes(seat.id)) {
      onChange(selected.filter((id) => id !== seat.id));
      return;
    }
    // When every seat is already chosen, the oldest choice gives way to the new one.
    const next = selected.length >= required ? [...selected.slice(1), seat.id] : [...selected, seat.id];
    onChange(next);
  }

  const canPreview = capability === "full";
  const previewSeat = focusSeat ?? map.seats.find((s) => s.id === selected[selected.length - 1]) ?? null;
  const localTime = route
    ? new Date(Date.parse(route.departureUtc) + progressMinute * 60000).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      })
    : "";

  const standAt = stand ?? standAtFor(map.layout, map.seats.find((s) => s.id === selected[selected.length - 1]) ?? map.seats.find((s) => s.row === map.layout.rows[Math.min(3, map.layout.rows.length - 1)]) ?? null);
  const photoLayout = photoColumns(map.layout);
  const markers: PanoMarker[] = photoSeatSpots(map.layout, map.seats, standAt).map((spot) => {
    const isSelected = selected.includes(spot.seat.id);
    const isRecommended = recommended.has(spot.seat.id);
    return {
      id: spot.seat.id,
      u: spot.u,
      v: spot.v,
      size: spot.size,
      label: seatAriaLabel(spot.seat, map, isSelected, isRecommended),
      className: isSelected ? "is-selected" : !spot.seat.available ? "is-taken" : isRecommended ? "is-recommended" : "is-free",
    };
  });
  const standingRow = map.layout.rows[standAt - 1];

  return (
    <section className="seat-picker" aria-label={caption ?? "Choose your seat"}>
      {advice && (
        <p className="seat-advisor" role="note">
          <span className="seat-advisor-icon" aria-hidden="true">☀</span>
          {advice.summary}
        </p>
      )}
      <p className="seat-picker-status" aria-live="polite">
        {selected.length
          ? `Selected ${selected.join(", ")} (${selected.length} of ${required}).`
          : `Choose ${required} seat${required === 1 ? "" : "s"}.`}
      </p>

      <div className={`seat-picker-body${showPreview && canPreview ? " with-preview" : ""}`}>
        <SeatGrid
          map={map}
          selected={selected}
          recommended={recommended}
          disabled={disabled}
          onToggle={(seat) => {
            toggle(seat);
            setStand(standAtFor(map.layout, seat));
          }}
          onFocusSeat={(seat) => seat && setFocusSeat(seat)}
        />

        <div className="seat-preview-side">
          {capability === "unknown" ? null : canPreview ? (
            showPreview ? (
              <div className="cabin-panel" role="region" aria-label="View from your seat">
                <div className="cabin-panel-head">
                  <strong>
                    View from {previewSeat ? `seat ${previewSeat.id}` : "the cabin"}
                    {previewSeat ? ` · ${seatPosition(map.layout, previewSeat.letter)}` : ""}
                  </strong>
                  <button type="button" className="text-link" onClick={() => setShowPreview(false)}>
                    Close preview
                  </button>
                </div>
                <div className="cabin-modes" role="group" aria-label="Preview type">
                  <button type="button" aria-pressed={viewMode === "photo"} onClick={() => setViewMode("photo")}>
                    Pick in the cabin · 360°
                  </button>
                  <button type="button" aria-pressed={viewMode === "sun"} onClick={() => setViewMode("sun")}>
                    3D cabin · seat views
                  </button>
                </div>
                {viewMode === "photo" ? (
                  <figure className="cabin-photo">
                    <PanoramaViewer
                      src={CABIN_PHOTO.src}
                      poster={CABIN_PHOTO.poster}
                      label="360° photo of an economy cabin with the flight's seats marked on it"
                      startYaw={84}
                      startPitch={-14}
                      autoTurn={false}
                      markers={disabled ? [] : markers}
                      markersLabel={`Seats around row ${standingRow}`}
                      onMarker={(id) => {
                        const seat = map.seats.find((s) => s.id === id);
                        if (!seat) return;
                        setStand(standAt); // keep the labels where they are
                        toggle(seat);
                      }}
                    />
                    <div className="cabin-walk">
                      <button
                        type="button"
                        className="button button-light button-small"
                        onClick={() => setStand(clampStand(map.layout, standAt - 1))}
                        disabled={standAt <= 1}
                      >
                        ↑ Towards the front
                      </button>
                      <span aria-live="polite">Standing at row {standingRow}</span>
                      <button
                        type="button"
                        className="button button-light button-small"
                        onClick={() => setStand(clampStand(map.layout, standAt + 1))}
                        disabled={standAt >= map.layout.rows.length}
                      >
                        Towards the back ↓
                      </button>
                    </div>
                    <ul className="cabin-photo-legend" aria-hidden="true">
                      <li><span className="pano-marker is-free" /> Free</li>
                      <li><span className="pano-marker is-recommended" /> Sunny side</li>
                      <li><span className="pano-marker is-selected" /> Yours</li>
                      <li><span className="pano-marker is-taken" /> Taken</li>
                    </ul>
                    <figcaption className="field-hint">
                      Click a seat in the photo to choose it; drag to look around. A comparable economy cabin (Boeing 787),
                      not this exact aircraft
                      {photoLayout.usesMiddleBlock ? "" : ": this aircraft has no middle block of seats, so its seats are shown on the photo's window-side seats"}
                      . Photo:{" "}
                      <a href={CABIN_PHOTO.source} target="_blank" rel="noreferrer">
                        {CABIN_PHOTO.credit}
                      </a>
                      ,{" "}
                      <a href={CABIN_PHOTO.licenceUrl} target="_blank" rel="noreferrer">
                        {CABIN_PHOTO.licence}
                      </a>
                      .
                    </figcaption>
                  </figure>
                ) : (
                  <div className="cabin-stage">
                    <CabinXray
                      layout={map.layout}
                      seats={map.seats}
                      selected={selected}
                      recommended={recommended}
                      focusSeat={previewSeat}
                      sun={sun}
                    />
                  </div>
                )}
                {previewSeat?.flags.noWindow && (
                  <p className="field-hint cabin-note" role="note">
                    Seat {previewSeat.id} is a window seat without a window: you will see the cabin wall.
                  </p>
                )}
                {route && viewMode === "sun" && (
                  <div className="cabin-slider field">
                    <label htmlFor={sliderId}>
                      Flight progress: {Math.round(progressMinute)} of {route.durationMinutes} min ({localTime} UTC)
                    </label>
                    <input
                      id={sliderId}
                      type="range"
                      min={0}
                      max={route.durationMinutes}
                      step={1}
                      value={Math.round(progressMinute)}
                      onChange={(e) => setMinute(Number(e.target.value))}
                      aria-valuetext={`${Math.round(progressMinute)} minutes after take-off, sun ${Math.round(sun.altitude)} degrees ${sun.altitude >= 0 ? "above" : "below"} the horizon`}
                    />
                    <div className="cabin-slider-ends" aria-hidden="true">
                      <span>Take-off</span>
                      <span>Landing</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button type="button" className="button button-light" onClick={() => setShowPreview(true)}>
                Preview the view from your seat (360°)
              </button>
            )
          ) : (
            <p className="field-hint">{FALLBACK_NOTE[capability]}</p>
          )}
        </div>
      </div>
    </section>
  );
}
