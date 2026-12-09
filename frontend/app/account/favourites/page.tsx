"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { ApiError } from "@/lib/api";
import {
  FAVOURITE_LABELS,
  favouriteHref,
  favouritesApi,
  type Favourite,
  type FavouritesPage,
} from "@/lib/favourites";
import { Badge, ConfirmDialog, EmptyState, Notice, Pagination, Skeleton, Toast } from "@/components/ui";

/** Saved hotels, flights, itineraries and stories; items no longer public show as unavailable. */
export default function FavouritesPage() {
  const { user } = useAuth();
  const traveler = user?.role === "USER";
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<FavouritesPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [removing, setRemoving] = useState<Favourite | null>(null);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");

  useEffect(() => {
    if (!traveler) return;
    const controller = new AbortController();
    favouritesApi
      .list(page, controller.signal)
      .then((res) => {
        // Removing the last item of a page leaves it empty: step back a page.
        if (!res.items.length && page > 1) {
          setPage(Math.max(1, res.pageCount));
          return;
        }
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof ApiError ? err.message : "Favourites could not be loaded.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [traveler, page, revision]);

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    setRemoveError("");
    try {
      await favouritesApi.remove(removing.id);
      setRemoving(null);
      setToast("Removed from favourites.");
      setRevision((r) => r + 1);
    } catch (err) {
      setRemoveError(err instanceof ApiError ? err.message : "The favourite could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  if (!traveler)
    return <Notice>Favourites are available to traveler accounts.</Notice>;

  return (
    <>
      <h2>Favourites</h2>
      <p className="muted-copy">Hotels, flights, itineraries and stories you saved.</p>
      <Notice error>{error}</Notice>
      {loading ? (
        <Skeleton />
      ) : !data?.items.length ? (
        <EmptyState>
          Nothing saved yet. Use the heart on a hotel, flight, itinerary or story to keep it here.
        </EmptyState>
      ) : (
        <>
          <p className="muted-copy">
            {data.total} saved {data.total === 1 ? "item" : "items"}
          </p>
          <ul className="favourite-list">
            {data.items.map((f) => (
              <li key={f.id} className={f.target ? undefined : "is-unavailable"}>
                <div>
                  <Badge>{FAVOURITE_LABELS[f.type]}</Badge>
                  {f.target ? (
                    <Link className="text-link" href={favouriteHref(f.type, f.target.id)}>
                      {f.target.title}
                    </Link>
                  ) : (
                    <span>
                      No longer available
                      <span className="muted-copy"> (removed, made private, departed or cancelled)</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="button button-small button-light"
                  onClick={() => {
                    setRemoveError("");
                    setRemoving(f);
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {data.pageCount > 1 && (
            <Pagination
              page={page}
              pageCount={data.pageCount}
              disabled={loading}
              onChange={(p) => {
                setLoading(true);
                setPage(p);
              }}
            />
          )}
        </>
      )}
      {removing && (
        <ConfirmDialog
          title="Remove from favourites?"
          busy={busy}
          error={removeError}
          onCancel={() => setRemoving(null)}
          onConfirm={() => void confirmRemove()}
        >
          <p>
            {removing.target ? `“${removing.target.title}”` : "This unavailable item"} will be removed from
            your favourites.
          </p>
        </ConfirmDialog>
      )}
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}
