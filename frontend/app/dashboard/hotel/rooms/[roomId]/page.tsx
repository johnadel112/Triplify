"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { hotelApi, HotelRoom, DateRange, RoomNightStatus } from "@/lib/moderators";
import { ApiError } from "@/lib/api";
import { FormField } from "@/components/form-field";
import { Notice, Skeleton } from "@/components/ui";
import { formatMoney } from "@/lib/bookings";

export default function RoomCalendarPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = use(params);
  const { user } = useAuth();
  const providerId = user?.providerId;

  const [room, setRoom] = useState<HotelRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);

  // Available ranges
  const [availRanges, setAvailRanges] = useState<DateRange[]>([]);
  const [savingAvail, setSavingAvail] = useState(false);
  const [availNotice, setAvailNotice] = useState("");
  const [availError, setAvailError] = useState("");

  // Blocked ranges
  const [blockedRanges, setBlockedRanges] = useState<DateRange[]>([]);
  const [savingBlocked, setSavingBlocked] = useState(false);
  const [blockedNotice, setBlockedNotice] = useState("");
  const [blockedError, setBlockedError] = useState("");

  useEffect(() => {
    if (!providerId) return;
    let active = true;

    hotelApi
      .findRoom(providerId, roomId)
      .then((found) => {
        if (!active) return;
        if (found) {
          setRoom(found);
          setAvailRanges(found.availability ?? []);
          setBlockedRanges(found.blocked ?? []);
        } else {
          setLoadError("Room not found in this hotel.");
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiError ? err.message : "Failed to load room details.",
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [providerId, roomId, revision]);

  // Available ranges handlers
  function handleAddAvail() {
    setAvailRanges([...availRanges, { from: "", to: "" }]);
  }

  function handleRemoveAvail(index: number) {
    setAvailRanges(availRanges.filter((_, i) => i !== index));
  }

  function handleAvailChange(index: number, field: keyof DateRange, val: string) {
    const next = [...availRanges];
    next[index] = { ...next[index], [field]: val };
    setAvailRanges(next);
  }

  async function handleSaveAvail(e: React.FormEvent) {
    e.preventDefault();
    if (!providerId || savingAvail) return;

    for (const r of availRanges) {
      if (!r.from || !r.to || r.from >= r.to) {
        setAvailError("All available ranges must have a valid check-in date before check-out date (YYYY-MM-DD).");
        return;
      }
    }

    setSavingAvail(true);
    setAvailError("");
    setAvailNotice("");

    try {
      const res = await hotelApi.replaceAvailability(providerId, roomId, availRanges);
      setAvailRanges(res.availability ?? availRanges);
      setAvailNotice("Room available date ranges updated successfully.");
      setRevision((r) => r + 1);
    } catch (err) {
      setAvailError(
        err instanceof ApiError ? err.message : "Failed to update available date ranges.",
      );
    } finally {
      setSavingAvail(false);
    }
  }

  // Blocked ranges handlers
  function handleAddBlocked() {
    setBlockedRanges([...blockedRanges, { from: "", to: "" }]);
  }

  function handleRemoveBlocked(index: number) {
    setBlockedRanges(blockedRanges.filter((_, i) => i !== index));
  }

  function handleBlockedChange(index: number, field: keyof DateRange, val: string) {
    const next = [...blockedRanges];
    next[index] = { ...next[index], [field]: val };
    setBlockedRanges(next);
  }

  async function handleSaveBlocked(e: React.FormEvent) {
    e.preventDefault();
    if (!providerId || savingBlocked) return;

    for (const r of blockedRanges) {
      if (!r.from || !r.to || r.from >= r.to) {
        setBlockedError("All blocked ranges must have a valid from date before to date (YYYY-MM-DD).");
        return;
      }
    }

    setSavingBlocked(true);
    setBlockedError("");
    setBlockedNotice("");

    try {
      const res = await hotelApi.replaceBlocked(providerId, roomId, blockedRanges);
      setBlockedRanges(res.blocked ?? blockedRanges);
      setBlockedNotice("Room blocked date ranges updated successfully.");
      setRevision((r) => r + 1);
    } catch (err) {
      setBlockedError(
        err instanceof ApiError ? err.message : "Failed to update blocked date ranges.",
      );
    } finally {
      setSavingBlocked(false);
    }
  }

  if (loading) return <Skeleton />;
  if (loadError) return <Notice error>{loadError}</Notice>;
  if (!room) return <Notice error>Room not found.</Notice>;

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <span className="section-kicker">ROOM CALENDAR</span>
          <h1>Room {room.number} Availability</h1>
          <p className="lede">
            <strong>{room.name}</strong> &bull; {room.type} &bull; {formatMoney(room.pricePerNight)} / night
          </p>
        </div>
        <div>
          <Link className="button" href="/dashboard/hotel/rooms" style={{ background: "transparent", color: "inherit", border: "1px solid var(--line)" }}>
            &larr; Back to rooms
          </Link>
        </div>
      </div>

      <div style={{ display: "grid", gap: "32px", maxWidth: "800px", marginTop: "24px" }}>
        {/* Bookable Availability Ranges */}
        <form className="settings-form" onSubmit={handleSaveAvail}>
          <h2>Bookable Date Ranges</h2>
          <p style={{ margin: "0 0 16px", fontSize: "0.9rem", color: "var(--muted)" }}>
            Dates within these ranges are open for guest bookings. Check-in date is inclusive; check-out date is exclusive.
          </p>
          <Notice>{availNotice}</Notice>
          <Notice error>{availError}</Notice>

          {availRanges.length === 0 ? (
            <p style={{ fontStyle: "italic", color: "var(--muted)", margin: "0 0 16px" }}>
              No bookable ranges yet: guests cannot book this room until you add at least one range.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "12px", marginBottom: "16px" }}>
              {availRanges.map((r, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr auto",
                    gap: "12px",
                    alignItems: "end",
                    border: "1px solid var(--line)",
                    padding: "12px",
                    borderRadius: "6px",
                  }}
                >
                  <FormField
                    label="From Date (Check-in)"
                    name={`avail-from-${idx}`}
                    type="date"
                    value={r.from}
                    onChange={(e) => handleAvailChange(idx, "from", e.target.value)}
                    required
                  />
                  <FormField
                    label="To Date (Check-out)"
                    name={`avail-to-${idx}`}
                    type="date"
                    value={r.to}
                    onChange={(e) => handleAvailChange(idx, "to", e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="button button-danger button-small"
                    onClick={() => handleRemoveAvail(idx)}
                    style={{ height: "42px", marginBottom: "16px" }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
            <button
              type="button"
              className="button button-small"
              onClick={handleAddAvail}
              style={{ background: "transparent", color: "inherit", border: "1px solid var(--line)" }}
            >
              + Add Available Range
            </button>
            <button className="button" type="submit" disabled={savingAvail}>
              {savingAvail ? "Saving dates…" : "Save Bookable Dates"}
            </button>
          </div>
        </form>

        {/* Blocked Date Ranges */}
        <form className="settings-form" onSubmit={handleSaveBlocked}>
          <h2>Blocked Dates (Maintenance / Closures)</h2>
          <p style={{ margin: "0 0 16px", fontSize: "0.9rem", color: "var(--muted)" }}>
            Blocked date ranges prevent guest bookings during renovations, private events, or seasonal closures. Cannot overlap existing confirmed guest bookings.
          </p>
          <Notice>{blockedNotice}</Notice>
          <Notice error>{blockedError}</Notice>

          {blockedRanges.length === 0 ? (
            <p style={{ fontStyle: "italic", color: "var(--muted)", margin: "0 0 16px" }}>
              No blocked date ranges currently set.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "12px", marginBottom: "16px" }}>
              {blockedRanges.map((r, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr auto",
                    gap: "12px",
                    alignItems: "end",
                    border: "1px solid var(--line)",
                    padding: "12px",
                    borderRadius: "6px",
                  }}
                >
                  <FormField
                    label="Block From Date"
                    name={`blocked-from-${idx}`}
                    type="date"
                    value={r.from}
                    onChange={(e) => handleBlockedChange(idx, "from", e.target.value)}
                    required
                  />
                  <FormField
                    label="Block To Date"
                    name={`blocked-to-${idx}`}
                    type="date"
                    value={r.to}
                    onChange={(e) => handleBlockedChange(idx, "to", e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="button button-danger button-small"
                    onClick={() => handleRemoveBlocked(idx)}
                    style={{ height: "42px", marginBottom: "16px" }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
            <button
              type="button"
              className="button button-small"
              onClick={handleAddBlocked}
              style={{ background: "transparent", color: "inherit", border: "1px solid var(--line)" }}
            >
              + Add Blocked Range
            </button>
            <button className="button" type="submit" disabled={savingBlocked}>
              {savingBlocked ? "Saving dates…" : "Save Blocked Dates"}
            </button>
          </div>
        </form>

        {providerId && <RoomStatusView hotelId={providerId} roomId={roomId} revision={revision} />}
      </div>
    </>
  );
}

const STATUS_LABEL: Record<RoomNightStatus["status"], string> = {
  AVAILABLE: "Available",
  BOOKED: "Booked",
  BLOCKED: "Blocked",
  NOT_AVAILABLE: "Not bookable",
};

/** HTL-08: each night of a chosen range as Available, Booked (with reference) or Blocked. */
function RoomStatusView({ hotelId, roomId, revision }: { hotelId: string; roomId: string; revision: number }) {
  const [from, setFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [result, setResult] = useState<{ key: string; days?: RoomNightStatus[]; error?: string }>({ key: "" });
  const key = `${from}|${to}|${revision}`;
  const valid = Boolean(from && to && from < to);

  useEffect(() => {
    if (!valid) return;
    let active = true;
    hotelApi.roomStatus(hotelId, roomId, from, to).then(
      (res) => active && setResult({ key, days: res.days }),
      (err: unknown) =>
        active && setResult({ key, error: err instanceof ApiError ? err.message : "Failed to load room status." }),
    );
    return () => {
      active = false;
    };
  }, [hotelId, roomId, from, to, key, valid]);

  return (
    <section className="settings-form" aria-labelledby="room-status-heading">
      <h2 id="room-status-heading">Room status by night</h2>
      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
        <FormField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <FormField label="To (exclusive)" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
      </div>
      {!valid ? (
        <p className="field-hint">Choose a start date before the end date (up to 30 nights).</p>
      ) : result.key !== key ? (
        <Skeleton />
      ) : result.error ? (
        <Notice error>{result.error}</Notice>
      ) : (
        <div className="table-wrap" role="region" aria-label="Room status by night" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Night</th>
                <th scope="col">Status</th>
                <th scope="col">Reservation</th>
              </tr>
            </thead>
            <tbody>
              {result.days?.map((day) => (
                <tr key={day.night}>
                  <th scope="row">{day.night}</th>
                  <td>{STATUS_LABEL[day.status]}</td>
                  <td>{day.status === "BOOKED" ? day.reference ?? `Held (${day.bookingStatus?.toLowerCase().replace("_", " ")})` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
