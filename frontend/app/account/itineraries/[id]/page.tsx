"use client";

import { refreshPublicPage } from "@/lib/revalidate";
import { BudgetSummary } from "@/components/budget-summary";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FormField } from "@/components/form-field";
import { ItineraryBookings, ItineraryPdfButton } from "@/components/itinerary-bookings";
import { ProtectedRoute } from "@/components/protected-route";
import {
  Badge,
  Breadcrumbs,
  Button,
  Checkbox,
  EmptyState,
  Notice,
  PageContainer,
  Select,
  Skeleton,
  Textarea,
  Toast,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  daysRemaining,
  itinerariesApi,
  MAX_ITINERARY_DAYS,
  type Activity,
  type BudgetCategory,
  type BudgetSummaryResponse,
  type Itinerary,
  type ItineraryFlightsResponse,
  type ItineraryHotelsResponse,
  type TransportType,
} from "@/lib/itineraries";

const BUDGET_CATEGORIES: BudgetCategory[] = [
  "FOOD",
  "ACCOMMODATION",
  "IN_CITY_TRANSPORT",
  "ACTIVITIES",
];

const TRANSPORT_TYPES: TransportType[] = [
  "FLIGHT",
  "TRAIN",
  "BUS",
  "CAR",
  "FERRY",
  "OTHER",
];

export default function EditItineraryPage() {
  const params = useParams<{ id: string }>();
  const itineraryId = params?.id ?? "";

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [countriesRaw, setCountriesRaw] = useState("");
  const [startDate, setStartDate] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);

  const [dayCityCode, setDayCityCode] = useState("");
  const [dayCityName, setDayCityName] = useState("");
  const [dayTheme, setDayTheme] = useState("");

  const [activityDrafts, setActivityDrafts] = useState<
    Record<
      string,
      {
        title: string;
        time: string;
        location: string;
        cost: string;
        currency: string;
        description: string;
      }
    >
  >({});

  const [budgetDrafts, setBudgetDrafts] = useState<
    Record<
      string,
      {
        category: BudgetCategory;
        amount: string;
        currency: string;
        description: string;
      }
    >
  >({});

  const [fromCity, setFromCity] = useState("");
  const [toCity, setToCity] = useState("");
  const [transportType, setTransportType] = useState<TransportType>("TRAIN");
  const [departureDate, setDepartureDate] = useState("");
  const [transportCost, setTransportCost] = useState("");
  const [transportCurrency, setTransportCurrency] = useState("USD");
  const [bookingRef, setBookingRef] = useState("");

  const [targetCurrency, setTargetCurrency] = useState("");
  const [budgetSummary, setBudgetSummary] =
    useState<BudgetSummaryResponse | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState("");

  const [hotelData, setHotelData] = useState<ItineraryHotelsResponse | null>(
    null,
  );
  const [flightOrigin, setFlightOrigin] = useState("");
  const [flightData, setFlightData] = useState<ItineraryFlightsResponse | null>(
    null,
  );

  const syncFormFromItinerary = useCallback((doc: Itinerary) => {
    setItinerary(doc);
    setTitle(doc.title ?? "");
    setCountriesRaw((doc.countries ?? []).join(", "));
    setStartDate(doc.startDate ?? "");
    setDescription(doc.description ?? "");
    setIsPublic(Boolean(doc.isPublic));
  }, []);

  const loadSummary = useCallback(
    async (currencyOverride?: string, signal?: AbortSignal) => {
      if (!itineraryId) return;
      setSummaryLoading(true);
      setSummaryError("");
      try {
        const res = await itinerariesApi.getBudgetSummary(
          itineraryId,
          currencyOverride || undefined,
          signal,
        );
        if (!signal?.aborted) setBudgetSummary(res);
      } catch (err) {
        if (!signal?.aborted) {
          setSummaryError(
            err instanceof ApiError
              ? err.message
              : "Could not load budget summary.",
          );
        }
      } finally {
        if (!signal?.aborted) setSummaryLoading(false);
      }
    },
    [itineraryId],
  );

  const loadSearchHelpers = useCallback(async (signal?: AbortSignal) => {
    if (!itineraryId) return;
    try {
      const [hotelsRes, flightsRes] = await Promise.all([
        itinerariesApi.getHotelSearch(itineraryId, {}, signal),
        itinerariesApi.getFlightSearch(itineraryId, {}, signal),
      ]);
      if (!signal?.aborted) {
        setHotelData(hotelsRes);
        setFlightData(flightsRes);
      }
    } catch {
      // Optional helper hints; ignore transient errors.
    }
  }, [itineraryId]);

  // ITN-03: loading starts true; state is only set in the request's settle
  // callbacks (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!itineraryId) return;
    const controller = new AbortController();
    const { signal } = controller;
    itinerariesApi.getById(itineraryId, signal).then(
      (doc) => {
        if (signal.aborted) return;
        syncFormFromItinerary(doc);
        setLoading(false);
        void loadSummary(undefined, signal);
        void loadSearchHelpers(signal);
      },
      (err: unknown) => {
        if (signal.aborted) return;
        setPageError(
          err instanceof ApiError ? err.message : "Could not load itinerary.",
        );
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [itineraryId, syncFormFromItinerary, loadSummary, loadSearchHelpers]);

  async function runMutation(
    action: () => Promise<Itinerary>,
    successMessage: string,
  ) {
    if (busy) return;
    setBusy(true);
    setPageError("");
    try {
      const updated = await action();
      // Public itinerary pages use ISR; any change (or going private) refreshes it.
      refreshPublicPage("itinerary", itineraryId);
      syncFormFromItinerary(updated);
      setToast(successMessage);
      void loadSummary(targetCurrency || undefined);
      void loadSearchHelpers();
    } catch (err) {
      setPageError(
        err instanceof ApiError ? err.message : "Action failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMetadata(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const countries = countriesRaw
      .split(",")
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);

    await runMutation(
      () =>
        itinerariesApi.update(itineraryId, {
          title: title.trim(),
          countries,
          startDate: startDate.trim(),
          description: description.trim() || undefined,
          isPublic,
        }),
      "Itinerary settings saved.",
    );
  }

  async function handleAddDay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dayCityCode.trim()) return;
    await runMutation(
      async () => {
        await itinerariesApi.addDay(itineraryId, {
          cityCode: dayCityCode.trim().toLowerCase(),
          cityName: dayCityName.trim() || undefined,
          theme: dayTheme.trim() || undefined,
        });
        return itinerariesApi.getById(itineraryId);
      },
      "Day added and dates recalculated.",
    );
    setDayCityCode("");
    setDayCityName("");
    setDayTheme("");
  }

  async function handleMoveDay(index: number, direction: -1 | 1) {
    if (!itinerary) return;
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= itinerary.days.length) return;
    const ordered = [...itinerary.days];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(nextIndex, 0, moved);
    const dayIds = ordered.map((d) => d._id);

    await runMutation(
      async () => {
        await itinerariesApi.reorderDays(itineraryId, dayIds);
        return itinerariesApi.getById(itineraryId);
      },
      "Days reordered and dates recalculated.",
    );
  }

  function getActivityDraft(dayId: string) {
    return (
      activityDrafts[dayId] ?? {
        title: "",
        time: "",
        location: "",
        cost: "",
        currency: "USD",
        description: "",
      }
    );
  }

  function setActivityDraftField(
    dayId: string,
    field: keyof ReturnType<typeof getActivityDraft>,
    value: string,
  ) {
    setActivityDrafts((prev) => ({
      ...prev,
      [dayId]: { ...getActivityDraft(dayId), [field]: value },
    }));
  }

  async function handleAddActivity(
    e: React.FormEvent<HTMLFormElement>,
    dayId: string,
  ) {
    e.preventDefault();
    const draft = getActivityDraft(dayId);
    if (!draft.title.trim()) return;
    const numericCost = draft.cost.trim() ? Number(draft.cost) : undefined;

    await runMutation(
      async () => {
        await itinerariesApi.addActivity(itineraryId, dayId, {
          title: draft.title.trim(),
          time: draft.time.trim() || undefined,
          location: draft.location.trim() || undefined,
          cost:
            numericCost !== undefined && !Number.isNaN(numericCost)
              ? numericCost
              : undefined,
          currency: draft.currency.trim().toUpperCase() || undefined,
          description: draft.description.trim() || undefined,
        });
        return itinerariesApi.getById(itineraryId);
      },
      "Activity added.",
    );

    setActivityDrafts((prev) => ({
      ...prev,
      [dayId]: {
        title: "",
        time: "",
        location: "",
        cost: "",
        currency: draft.currency || "USD",
        description: "",
      },
    }));
  }

  async function handleUploadActivityImages(
    activity: Activity,
    files: FileList | null,
  ) {
    if (!files || files.length === 0) return;
    const selected = Array.from(files).slice(0, 5);
    await runMutation(
      async () => {
        await itinerariesApi.uploadActivityImages(activity._id, selected);
        return itinerariesApi.getById(itineraryId);
      },
      `Uploaded ${selected.length} image(s) to "${activity.title}".`,
    );
  }

  function getBudgetDraft(dayId: string) {
    return (
      budgetDrafts[dayId] ?? {
        category: "FOOD" as BudgetCategory,
        amount: "",
        currency: "USD",
        description: "",
      }
    );
  }

  function setBudgetDraftField(
    dayId: string,
    field: keyof ReturnType<typeof getBudgetDraft>,
    value: string,
  ) {
    setBudgetDrafts((prev) => ({
      ...prev,
      [dayId]: { ...getBudgetDraft(dayId), [field]: value },
    }));
  }

  async function handleAddDayBudget(
    e: React.FormEvent<HTMLFormElement>,
    dayId: string,
  ) {
    e.preventDefault();
    const draft = getBudgetDraft(dayId);
    const amountNum = Number(draft.amount);
    if (Number.isNaN(amountNum) || amountNum < 0) return;

    await runMutation(
      async () => {
        await itinerariesApi.addDayBudget(itineraryId, dayId, {
          category: draft.category,
          amount: amountNum,
          currency: draft.currency.trim().toUpperCase() || "USD",
          description: draft.description.trim() || undefined,
        });
        return itinerariesApi.getById(itineraryId);
      },
      "Daily budget entry added.",
    );

    setBudgetDrafts((prev) => ({
      ...prev,
      [dayId]: {
        category: draft.category,
        amount: "",
        currency: draft.currency || "USD",
        description: "",
      },
    }));
  }

  async function handleAddTransportCost(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const amountNum = Number(transportCost);
    if (!fromCity.trim() || !toCity.trim() || Number.isNaN(amountNum)) return;

    await runMutation(
      async () => {
        await itinerariesApi.addTransportCost(itineraryId, {
          fromCity: fromCity.trim().toLowerCase(),
          toCity: toCity.trim().toLowerCase(),
          transportType,
          departureDate: departureDate.trim() || undefined,
          cost: amountNum,
          currency: transportCurrency.trim().toUpperCase() || "USD",
          bookingReference: bookingRef.trim() || undefined,
        });
        return itinerariesApi.getById(itineraryId);
      },
      "Intercity transport cost added.",
    );

    setFromCity("");
    setToCity("");
    setDepartureDate("");
    setTransportCost("");
    setBookingRef("");
  }

  async function handleRunFlightSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const originCode = flightOrigin.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(originCode)) {
      setPageError("Enter a 3-letter IATA origin airport code (e.g., CAI).");
      return;
    }
    setBusy(true);
    setPageError("");
    try {
      const res = await itinerariesApi.getFlightSearch(itineraryId, {
        origin: originCode,
      });
      setFlightData(res);
    } catch (err) {
      setPageError(
        err instanceof ApiError ? err.message : "Could not search flights.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProtectedRoute roles={["USER", "ADMIN"]}>
      <PageContainer>
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "My account", href: "/account" },
            { label: "My itineraries", href: "/account/itineraries" },
            { label: itinerary?.title ?? "Edit itinerary" },
          ]}
        />

        <Toast message={toast} onDismiss={() => setToast("")} />
        <Notice error>{pageError}</Notice>

        {loading ? (
          <Skeleton />
        ) : !itinerary ? (
          <EmptyState>Itinerary not found.</EmptyState>
        ) : (
          <div className="stack">
            <section className="card">
              <div className="card-header">
                <div>
                  <h1>{itinerary.title}</h1>
                  <p>
                    {itinerary.days.length}{" "}
                    {itinerary.days.length === 1 ? "day" : "days"} · Starts{" "}
                    {itinerary.startDate}
                  </p>
                </div>
                <div className="card-header-actions">
                  <Badge>{itinerary.isPublic ? "Public" : "Private"}</Badge>
                  <ItineraryPdfButton itineraryId={itinerary._id} />
                </div>
              </div>

              {itinerary.isPublic && (
                <p>
                  Public link:{" "}
                  <Link href={`/itineraries/${itinerary._id}`}>
                    /itineraries/{itinerary._id}
                  </Link>
                </p>
              )}

              <form onSubmit={(e) => void handleSaveMetadata(e)} className="stack">
                <FormField
                  label="Title"
                  name="title"
                  maxLength={100}
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <FormField
                  label="Countries (comma-separated)"
                  name="countries"
                  required
                  value={countriesRaw}
                  onChange={(e) => setCountriesRaw(e.target.value)}
                />
                <FormField
                  label="Start date"
                  name="startDate"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <Textarea
                  label="Description"
                  name="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <Checkbox
                  label="Public itinerary (visible in public search and cloneable by travelers)"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                <div className="actions">
                  <Button type="submit" disabled={busy}>
                    {busy ? "Saving..." : "Save trip settings"}
                  </Button>
                </div>
              </form>
            </section>

            <section className="card">
              <h2>Flight & hotel search entry points</h2>
              {Array.isArray(hotelData?.cityGroups) &&
                hotelData.cityGroups.length > 0 && (
                  <div>
                    <h3>City stay groups (hotel dates)</h3>
                    <ul>
                      {hotelData.cityGroups.map((grp, idx) => (
                        <li key={`${grp.cityCode}-${grp.startDay}-${idx}`}>
                          Days {grp.startDay}–{grp.endDay}:{" "}
                          <strong>{grp.cityName || grp.cityCode}</strong> · Check-in{" "}
                          {grp.checkInDate} → Check-out {grp.checkOutDate} (
                          {grp.nights} {grp.nights === 1 ? "night" : "nights"})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              <form
                onSubmit={(e) => void handleRunFlightSearch(e)}
                className="actions"
              >
                <FormField
                  label="Origin airport (IATA)"
                  name="flightOrigin"
                  maxLength={3}
                  placeholder="CAI"
                  value={flightOrigin}
                  onChange={(e) => setFlightOrigin(e.target.value.toUpperCase())}
                />
                <Button type="submit" disabled={busy}>
                  Find flights for trip
                </Button>
              </form>

              {Array.isArray(flightData?.outbound) && (
                <p>
                  Found {flightData.outbound.length} outbound flight option(s)
                  {flightData.flightSearch
                    ? ` from ${flightData.flightSearch.origin} on ${flightData.flightSearch.date}`
                    : ""}
                  .
                </p>
              )}
            </section>

            <section className="card">
              <h2>Days, activities & daily budgets</h2>

              <form onSubmit={(e) => void handleAddDay(e)} className="actions">
                <FormField
                  label="City code"
                  name="dayCityCode"
                  required
                  placeholder="paris"
                  value={dayCityCode}
                  onChange={(e) => setDayCityCode(e.target.value)}
                />
                <FormField
                  label="City name (optional)"
                  name="dayCityName"
                  placeholder="Paris"
                  value={dayCityName}
                  onChange={(e) => setDayCityName(e.target.value)}
                />
                <FormField
                  label="Day theme (optional)"
                  name="dayTheme"
                  placeholder="Museums & River Walk"
                  value={dayTheme}
                  onChange={(e) => setDayTheme(e.target.value)}
                />
                <Button type="submit" disabled={busy || daysRemaining(itinerary.days.length) === 0}>
                  Add day
                </Button>
              </form>
              <p className="muted" role={daysRemaining(itinerary.days.length) === 0 ? "status" : undefined}>
                {daysRemaining(itinerary.days.length) === 0
                  ? `This itinerary has reached the ${MAX_ITINERARY_DAYS}-day limit. Remove a day to add another.`
                  : `${itinerary.days.length} of ${MAX_ITINERARY_DAYS} days used.`}
              </p>

              {itinerary.days.length === 0 ? (
                <EmptyState>
                  No days added yet. Add your first city day above.
                </EmptyState>
              ) : (
                <div className="stack">
                  {itinerary.days.map((day, dayIdx) => {
                    const actDraft = getActivityDraft(day._id);
                    const budDraft = getBudgetDraft(day._id);

                    return (
                      <article key={day._id} className="card">
                        <div className="card-header">
                          <div>
                            <h3>
                              Day {day.dayNumber} · {day.date} —{" "}
                              {day.cityName || day.cityCode.toUpperCase()}
                            </h3>
                            {day.theme && <p>Theme: {day.theme}</p>}
                          </div>
                          <div className="actions">
                            <Button
                              type="button"
                              disabled={busy || dayIdx === 0}
                              onClick={() => void handleMoveDay(dayIdx, -1)}
                            >
                              Move up
                            </Button>
                            <Button
                              type="button"
                              disabled={
                                busy || dayIdx === itinerary.days.length - 1
                              }
                              onClick={() => void handleMoveDay(dayIdx, 1)}
                            >
                              Move down
                            </Button>
                            <Button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runMutation(
                                  async () => {
                                    await itinerariesApi.deleteDay(
                                      itineraryId,
                                      day._id,
                                    );
                                    return itinerariesApi.getById(itineraryId);
                                  },
                                  "Day deleted and dates recalculated.",
                                )
                              }
                            >
                              Delete day
                            </Button>
                          </div>
                        </div>

                        <div>
                          <h4>Activities</h4>
                          {day.activities.length === 0 ? (
                            <p>No activities on this day yet.</p>
                          ) : (
                            <ul className="stack">
                              {day.activities.map((act) => (
                                <li key={act._id} className="card">
                                  <div className="card-header">
                                    <div>
                                      <strong>
                                        {act.time ? `${act.time} — ` : ""}
                                        {act.title}
                                      </strong>
                                      {act.location && (
                                        <p>Location: {act.location}</p>
                                      )}
                                      {typeof act.cost === "number" && (
                                        <p>
                                          Cost: {act.cost}{" "}
                                          {act.currency || "USD"}
                                        </p>
                                      )}
                                      {act.description && (
                                        <p>{act.description}</p>
                                      )}
                                    </div>
                                    <Button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void runMutation(
                                          async () => {
                                            await itinerariesApi.deleteActivity(
                                              act._id,
                                            );
                                            return itinerariesApi.getById(
                                              itineraryId,
                                            );
                                          },
                                          "Activity removed.",
                                        )
                                      }
                                    >
                                      Remove activity
                                    </Button>
                                  </div>

                                  <div>
                                    <label>
                                      Upload activity images (up to 5, max 5MB
                                      each)
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        multiple
                                        disabled={busy}
                                        onChange={(e) => {
                                          void handleUploadActivityImages(
                                            act,
                                            e.target.files,
                                          );
                                          e.target.value = "";
                                        }}
                                      />
                                    </label>

                                    {act.images && act.images.length > 0 && (
                                      <div className="actions">
                                        {act.images.map((img) => (
                                          <div key={img._id}>
                                            {/* eslint-disable-next-line @next/next/no-img-element -- owner-only media needs the session cookie, which the image optimizer does not send */}
                                            <img
                                              src={itinerariesApi.getActivityMediaUrl(
                                                img.filename,
                                                true,
                                              )}
                                              alt={img.originalName || act.title}
                                              width={96}
                                              height={64}
                                            />
                                            <Button
                                              type="button"
                                              disabled={busy}
                                              onClick={() =>
                                                void runMutation(
                                                  async () => {
                                                    await itinerariesApi.deleteActivityImage(
                                                      act._id,
                                                      img._id,
                                                    );
                                                    return itinerariesApi.getById(
                                                      itineraryId,
                                                    );
                                                  },
                                                  "Activity image deleted.",
                                                )
                                              }
                                            >
                                              Delete image
                                            </Button>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}

                          <form
                            onSubmit={(e) =>
                              void handleAddActivity(e, day._id)
                            }
                            className="actions"
                          >
                            <FormField
                              label="Activity title"
                              name={`act-title-${day._id}`}
                              required
                              placeholder="Visit Louvre"
                              value={actDraft.title}
                              onChange={(e) =>
                                setActivityDraftField(
                                  day._id,
                                  "title",
                                  e.target.value,
                                )
                              }
                            />
                            <FormField
                              label="Time"
                              name={`act-time-${day._id}`}
                              placeholder="10:00"
                              value={actDraft.time}
                              onChange={(e) =>
                                setActivityDraftField(
                                  day._id,
                                  "time",
                                  e.target.value,
                                )
                              }
                            />
                            <FormField
                              label="Location"
                              name={`act-loc-${day._id}`}
                              placeholder="Paris"
                              value={actDraft.location}
                              onChange={(e) =>
                                setActivityDraftField(
                                  day._id,
                                  "location",
                                  e.target.value,
                                )
                              }
                            />
                            <FormField
                              label="Cost"
                              name={`act-cost-${day._id}`}
                              type="number"
                              min={0}
                              step="0.01"
                              value={actDraft.cost}
                              onChange={(e) =>
                                setActivityDraftField(
                                  day._id,
                                  "cost",
                                  e.target.value,
                                )
                              }
                            />
                            <FormField
                              label="Currency"
                              name={`act-cur-${day._id}`}
                              maxLength={3}
                              value={actDraft.currency}
                              onChange={(e) =>
                                setActivityDraftField(
                                  day._id,
                                  "currency",
                                  e.target.value.toUpperCase(),
                                )
                              }
                            />
                            <Button type="submit" disabled={busy}>
                              Add activity
                            </Button>
                          </form>
                        </div>

                        <div>
                          <h4>Day budget items</h4>
                          {day.budgets.length > 0 && (
                            <ul>
                              {day.budgets.map((b) => (
                                <li key={b._id}>
                                  {b.category}: {b.amount} {b.currency}
                                  {b.description ? ` — ${b.description}` : ""}{" "}
                                  <Button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void runMutation(
                                        async () => {
                                          await itinerariesApi.deleteDayBudget(
                                            b._id,
                                          );
                                          return itinerariesApi.getById(
                                            itineraryId,
                                          );
                                        },
                                        "Budget item removed.",
                                      )
                                    }
                                  >
                                    Remove
                                  </Button>
                                </li>
                              ))}
                            </ul>
                          )}

                          <form
                            onSubmit={(e) =>
                              void handleAddDayBudget(e, day._id)
                            }
                            className="actions"
                          >
                            <Select
                              label="Category"
                              value={budDraft.category}
                              onChange={(e) =>
                                setBudgetDraftField(
                                  day._id,
                                  "category",
                                  e.target.value,
                                )
                              }
                            >
                              {BUDGET_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </Select>
                            <FormField
                              label="Amount"
                              name={`bud-amt-${day._id}`}
                              type="number"
                              min={0}
                              step="0.01"
                              required
                              value={budDraft.amount}
                              onChange={(e) =>
                                setBudgetDraftField(
                                  day._id,
                                  "amount",
                                  e.target.value,
                                )
                              }
                            />
                            <FormField
                              label="Currency"
                              name={`bud-cur-${day._id}`}
                              maxLength={3}
                              required
                              value={budDraft.currency}
                              onChange={(e) =>
                                setBudgetDraftField(
                                  day._id,
                                  "currency",
                                  e.target.value.toUpperCase(),
                                )
                              }
                            />
                            <FormField
                              label="Note"
                              name={`bud-desc-${day._id}`}
                              value={budDraft.description}
                              onChange={(e) =>
                                setBudgetDraftField(
                                  day._id,
                                  "description",
                                  e.target.value,
                                )
                              }
                            />
                            <Button type="submit" disabled={busy}>
                              Add budget
                            </Button>
                          </form>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card">
              <h2>Intercity transportation costs</h2>
              {itinerary.transportCosts.length > 0 && (
                <ul>
                  {itinerary.transportCosts.map((tc) => (
                    <li key={tc._id}>
                      {tc.transportType}: {tc.fromCity} → {tc.toCity} ·{" "}
                      {tc.cost} {tc.currency}
                      {tc.departureDate ? ` (${tc.departureDate})` : ""}{" "}
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runMutation(
                            async () => {
                              await itinerariesApi.deleteTransportCost(tc._id);
                              return itinerariesApi.getById(itineraryId);
                            },
                            "Transport cost removed.",
                          )
                        }
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              )}

              <form
                onSubmit={(e) => void handleAddTransportCost(e)}
                className="actions"
              >
                <FormField
                  label="From city"
                  name="fromCity"
                  required
                  placeholder="paris"
                  value={fromCity}
                  onChange={(e) => setFromCity(e.target.value)}
                />
                <FormField
                  label="To city"
                  name="toCity"
                  required
                  placeholder="london"
                  value={toCity}
                  onChange={(e) => setToCity(e.target.value)}
                />
                <Select
                  label="Transport type"
                  value={transportType}
                  onChange={(e) =>
                    setTransportType(e.target.value as TransportType)
                  }
                >
                  {TRANSPORT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
                <FormField
                  label="Departure date"
                  name="departureDate"
                  type="date"
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                />
                <FormField
                  label="Cost"
                  name="transportCost"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={transportCost}
                  onChange={(e) => setTransportCost(e.target.value)}
                />
                <FormField
                  label="Currency"
                  name="transportCurrency"
                  maxLength={3}
                  required
                  value={transportCurrency}
                  onChange={(e) =>
                    setTransportCurrency(e.target.value.toUpperCase())
                  }
                />
                <FormField
                  label="Booking ref"
                  name="bookingRef"
                  value={bookingRef}
                  onChange={(e) => setBookingRef(e.target.value)}
                />
                <Button type="submit" disabled={busy}>
                  Add transport cost
                </Button>
              </form>
            </section>

            <ItineraryBookings itineraryId={itinerary._id} />

            <section className="card">
              <h2>Budget summary & currency conversion</h2>
              <div className="actions">
                <FormField
                  label="Target currency (3-letter code)"
                  name="targetCurrency"
                  maxLength={3}
                  placeholder="USD, EUR, EGP"
                  value={targetCurrency}
                  onChange={(e) =>
                    setTargetCurrency(e.target.value.toUpperCase())
                  }
                />
                <Button
                  type="button"
                  disabled={summaryLoading}
                  onClick={() =>
                    void loadSummary(targetCurrency.trim() || undefined)
                  }
                >
                  {summaryLoading ? "Converting..." : "Convert / Refresh summary"}
                </Button>
              </div>

              <Notice error>{summaryError}</Notice>

              {budgetSummary && <BudgetSummary summary={budgetSummary} />}
            </section>
          </div>
        )}
      </PageContainer>
    </ProtectedRoute>
  );
}