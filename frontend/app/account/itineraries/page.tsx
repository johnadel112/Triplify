"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/protected-route";
import {
  Badge,
  Breadcrumbs,
  Button,
  ConfirmDialog,
  EmptyState,
  Notice,
  PageContainer,
  Pagination,
  Skeleton,
  Toast,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import { itinerariesApi, type Itinerary } from "@/lib/itineraries";

export default function MyItinerariesPage() {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Itinerary[]>([]);
  const [pageCount, setPageCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const loadItineraries = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      try {
        const res = await itinerariesApi.listMine(targetPage, signal);
        if (!signal?.aborted) {
          setItems(res.items ?? []);
          setPageCount(Math.max(1, res.pageCount ?? 1));
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not load your itineraries.",
          );
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadItineraries(page, controller.signal);
    return () => controller.abort();
  }, [page, loadItineraries]);

  async function handleConfirmDelete() {
    if (!deletingId || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await itinerariesApi.delete(deletingId);
      setDeletingId(null);
      setToast("Itinerary deleted.");
      await loadItineraries(page);
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : "Failed to delete itinerary.",
      );
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <ProtectedRoute roles={["USER", "ADMIN"]}>
      <PageContainer>
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "My account", href: "/account" },
            { label: "My itineraries" },
          ]}
        />

        <div className="page-header">
          <div>
            <h1>My itineraries</h1>
            <p>Plan multi-day trips, track daily budgets, and manage sharing.</p>
          </div>
          <div className="actions">
            <Link href="/itineraries" className="button">
              Browse public trips
            </Link>
            <Link href="/account/itineraries/new" className="button">
              New itinerary
            </Link>
          </div>
        </div>

        <Toast message={toast} onDismiss={() => setToast("")} />
        <Notice error>{error}</Notice>

        {loading ? (
          <Skeleton />
        ) : items.length === 0 ? (
          <EmptyState>
            You have no itineraries yet. Create your first trip to start adding
            days, activities, and budgets.
          </EmptyState>
        ) : (
          <>
            <div className="stack">
              {items.map((item) => {
                const cityLabels =
                  item.cityGroups && item.cityGroups.length > 0
                    ? item.cityGroups.map(
                        (g) => g.cityName || g.cityCode.toUpperCase(),
                      )
                    : item.days.map(
                        (d) => d.cityName || d.cityCode.toUpperCase(),
                      );
                const uniqueCities = Array.from(new Set(cityLabels));

                return (
                  <article key={item._id} className="card">
                    <div className="card-header">
                      <div>
                        <h2>{item.title}</h2>
                        <p>
                          Starts {item.startDate} · {item.days.length}{" "}
                          {item.days.length === 1 ? "day" : "days"}
                          {item.countries.length > 0
                            ? ` · ${item.countries.join(", ")}`
                            : ""}
                        </p>
                      </div>
                      <Badge>{item.isPublic ? "Public" : "Private"}</Badge>
                    </div>

                    {item.description && <p>{item.description}</p>}

                    {uniqueCities.length > 0 && (
                      <p>Cities: {uniqueCities.join(" → ")}</p>
                    )}

                    {item.clonedFrom && (
                      <p>
                        Cloned from {item.clonedFrom.originalAuthorName}
                      </p>
                    )}

                    <div className="actions">
                      <Link
                        href={`/account/itineraries/${item._id}`}
                        className="button"
                      >
                        Edit & plan
                      </Link>
                      <Button
                        type="button"
                        onClick={() => {
                          setDeleteError("");
                          setDeletingId(item._id);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>

            <Pagination
              page={page}
              pageCount={pageCount}
              disabled={loading}
              onChange={(nextPage) => setPage(nextPage)}
            />
          </>
        )}

        {deletingId && (
          <ConfirmDialog
            title="Delete itinerary"
            busy={deleteBusy}
            error={deleteError}
            onCancel={() => {
              if (!deleteBusy) setDeletingId(null);
            }}
            onConfirm={() => void handleConfirmDelete()}
          >
            This permanently deletes this itinerary along with its days,
            activities, budget items, and transport costs.
          </ConfirmDialog>
        )}
      </PageContainer>
    </ProtectedRoute>
  );
}