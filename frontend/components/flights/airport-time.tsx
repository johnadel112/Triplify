"use client";

import { useSyncExternalStore } from "react";
import { flightsApi } from "@/lib/flights";

/**
 * GEN-06: flight times are shown in each airport's own time zone, never the viewer's.
 * The airport list (code -> IANA zone) is loaded once per page and shared by every time shown.
 */
let zones: Record<string, string> = {};
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load() {
  loading ??= flightsApi
    .airports()
    .then((list) => {
      zones = Object.fromEntries(list.map((a) => [a.iataCode, a.timeZone]));
      listeners.forEach((notify) => notify());
    })
    .catch(() => {
      loading = null; // try again next time a time is shown
    });
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  load();
  return () => listeners.delete(notify);
}

const EMPTY: Record<string, string> = {};

/** Airport code -> IANA time zone, once loaded. */
export function useAirportZones(): Record<string, string> {
  return useSyncExternalStore(subscribe, () => zones, () => EMPTY);
}

/** "19 Dec 2026, 10:30" in the given zone (UTC when unknown). */
export function formatAirportDateTime(iso: string, timeZone?: string, withYear = true) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    timeZone: timeZone || "UTC",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** A flight time at an airport, labelled with that airport's code, e.g. "19 Dec 2026, 10:30 CAI time". */
export function AirportTime({ iso, airport, withYear = true }: { iso: string; airport: string; withYear?: boolean }) {
  const known = useAirportZones();
  const zone = known[airport];
  return (
    <time dateTime={iso} title={zone ? `${airport} local time (${zone})` : "UTC"}>
      {formatAirportDateTime(iso, zone, withYear)} {zone ? `${airport} time` : "UTC"}
    </time>
  );
}
