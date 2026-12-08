"use client";

import { useId, useMemo, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { SeatGrid } from "./seat-grid";
import { adviseWindow, recommendedSeats, sampleAt } from "@/lib/seats/advisor";
import { seatPosition, type RouteInfo, type Seat, type SeatMap } from "@/lib/seats/types";

// Three.js only loads when someone opens the preview, and never on the server.
const CabinPreview3D = dynamic(() => import("./cabin-preview-3d"), {
  ssr: false,
  loading: () => <p className="cabin-loading" role="status">Loading the cabin preview…</p>,
});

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
  const [showPreview, setShowPreview] = useState(false);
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
          onToggle={toggle}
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
                <div className="cabin-stage">
                  <CabinPreview3D layout={map.layout} seats={map.seats} selected={selected} focusSeat={previewSeat} sun={sun} />
                </div>
                {previewSeat?.flags.noWindow && (
                  <p className="field-hint cabin-note" role="note">
                    Seat {previewSeat.id} is a window seat without a window: you will see the cabin wall.
                  </p>
                )}
                {route && (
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
                Preview the view from your seat (3D)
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
