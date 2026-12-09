"use client";

import { FavouriteButton } from "@/components/favourite-button";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { FormField } from "@/components/form-field";
import {
  Badge,
  Breadcrumbs,
  Button,
  EmptyState,
  Notice,
  PageContainer,
  Skeleton,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import { itinerariesApi, type Itinerary } from "@/lib/itineraries";

export default function PublicItineraryDetailPage() {
  const params = useParams<{ id: string }>();
  const itineraryId = params?.id ?? "";
  const { user } = useAuth();
  const router = useRouter();

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [cloneTitle, setCloneTitle] = useState("");
  const [cloneStartDate, setCloneStartDate] = useState("");
  const [cloning, setCloning] = useState(false);

  // ITN-21: loading starts true; state is only set in the request's settle
  // callbacks (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!itineraryId) return;
    const controller = new AbortController();
    itinerariesApi.getPublicById(itineraryId, controller.signal).then(
      (doc) => {
        if (controller.signal.aborted) return;
        setItinerary(doc);
        setCloneTitle(`${doc.title} (Copy)`.slice(0, 100));
        setCloneStartDate(doc.startDate);
        setLoading(false);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not load public itinerary.",
        );
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [itineraryId]);

  async function handleClone(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user) {
      router.push(
        `/login?next=${encodeURIComponent(`/itineraries/${itineraryId}`)}`,
      );
      return;
    }
    if (cloning) return;
    setCloning(true);
    setError("");
    try {
      const cloned = await itinerariesApi.clone(itineraryId, {
        title: cloneTitle.trim() || undefined,
        startDate: cloneStartDate.trim() || undefined,
      });
      router.push(`/account/itineraries/${cloned._id}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not clone itinerary.",
      );
    } finally {
      setCloning(false);
    }
  }

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Public itineraries", href: "/itineraries" },
          { label: itinerary?.title ?? "Itinerary details" },
        ]}
      />

      <Notice error>{error}</Notice>

      {loading ? (
        <Skeleton />
      ) : !itinerary ? (
        <EmptyState>Public itinerary not found.</EmptyState>
      ) : (
        <div className="stack">
          <section className="card">
            <div className="card-header">
              <div>
                <h1>{itinerary.title}</h1>
                <p>
                  Starts {itinerary.startDate} · {itinerary.days.length}{" "}
                  {itinerary.days.length === 1 ? "day" : "days"}
                  {itinerary.countries.length > 0
                    ? ` · ${itinerary.countries.join(", ")}`
                    : ""}
                </p>
              </div>
              <div className="card-header-actions">
                <Badge>Public</Badge>
                <FavouriteButton type="ITINERARY" targetId={itinerary._id} title={itinerary.title} />
              </div>
            </div>

            {itinerary.description && <p>{itinerary.description}</p>}

            {itinerary.clonedFrom && (
              <p>
                Originally created by{" "}
                {itinerary.clonedFrom.originalAuthorName}
              </p>
            )}

            <form onSubmit={(e) => void handleClone(e)} className="actions">
              <FormField
                label="Cloned title"
                name="cloneTitle"
                maxLength={100}
                value={cloneTitle}
                onChange={(e) => setCloneTitle(e.target.value)}
              />
              <FormField
                label="New start date"
                name="cloneStartDate"
                type="date"
                value={cloneStartDate}
                onChange={(e) => setCloneStartDate(e.target.value)}
              />
              <Button type="submit" disabled={cloning}>
                {cloning
                  ? "Cloning..."
                  : user
                    ? "Clone into my itineraries"
                    : "Sign in to clone"}
              </Button>
            </form>
          </section>

          <section className="stack">
            <h2>Day-by-day plan</h2>
            {itinerary.days.length === 0 ? (
              <EmptyState>No days listed in this itinerary.</EmptyState>
            ) : (
              itinerary.days.map((day) => (
                <article key={day._id} className="card">
                  <h3>
                    Day {day.dayNumber} · {day.date} —{" "}
                    {day.cityName || day.cityCode.toUpperCase()}
                  </h3>
                  {day.theme && <p>Theme: {day.theme}</p>}

                  {day.activities.length === 0 ? (
                    <p>No activities listed for this day.</p>
                  ) : (
                    <ul className="stack">
                      {day.activities.map((act) => (
                        <li key={act._id}>
                          <strong>
                            {act.time ? `${act.time} — ` : ""}
                            {act.title}
                          </strong>
                          {act.location ? ` (${act.location})` : ""}
                          {typeof act.cost === "number"
                            ? ` · ${act.cost} ${act.currency || "USD"}`
                            : ""}
                          {act.description && <p>{act.description}</p>}
                          {act.images && act.images.length > 0 && (
                            <div className="actions">
                              {act.images.map((img) => (
                                <img
                                  key={img._id}
                                  src={itinerariesApi.getActivityMediaUrl(
                                    img.filename,
                                    false,
                                  )}
                                  alt={img.originalName || act.title}
                                  width={120}
                                  height={80}
                                />
                              ))}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))
            )}
          </section>
        </div>
      )}
    </PageContainer>
  );
}