"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import type { OwnedPost } from "@/lib/blog";
import { blogItineraryApi, linkableItineraries, loadAllMyItineraries } from "@/lib/blog-itinerary";
import type { Itinerary } from "@/lib/itineraries";
import { Button, ConfirmDialog, Notice, Select, Skeleton } from "@/components/ui";

/** BLG-13: link one of the author's public itineraries to a saved story. */
export function BlogItineraryLink({
  post,
  onChange,
}: {
  post: OwnedPost;
  onChange(itinerary: OwnedPost["itinerary"]): void;
}) {
  const [options, setOptions] = useState<Itinerary[] | null>(null);
  const [choice, setChoice] = useState(post.itinerary?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadAllMyItineraries(controller.signal)
      .then((items) => setOptions(linkableItineraries(items)))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setOptions([]);
        setError(err instanceof ApiError ? err.message : "Your itineraries could not be loaded.");
      });
    return () => controller.abort();
  }, []);

  async function link() {
    const picked = options?.find((o) => o._id === choice);
    if (!picked || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await blogItineraryApi.link(post.id, picked._id);
      onChange({ id: picked._id, title: picked.title });
      setNotice(`Linked “${picked.title}”.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The itinerary could not be linked.");
    } finally {
      setBusy(false);
    }
  }

  async function unlink() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await blogItineraryApi.unlink(post.id);
      onChange(null);
      setChoice("");
      setConfirmRemove(false);
      setNotice("Itinerary link removed.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The link could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  const current = post.itinerary;

  return (
    <fieldset className="blog-card blog-itinerary-link">
      <legend>Linked itinerary</legend>
      <p>
        Readers see a card linking to the trip under your story. Only your public itineraries can be
        linked; if one becomes private, the card disappears.
      </p>
      {current ? (
        <p>
          Linked:{" "}
          <Link className="text-link" href={`/itineraries/${current.id}`} prefetch={false}>
            {current.title}
          </Link>
        </p>
      ) : (
        <p className="muted-copy">No itinerary linked.</p>
      )}
      <Notice>{notice}</Notice>
      <Notice error>{error}</Notice>
      {options === null ? (
        <Skeleton />
      ) : options.length === 0 ? (
        <p className="muted-copy">
          You have no public itineraries yet.{" "}
          <Link className="text-link" href="/account/itineraries">
            Make one public
          </Link>{" "}
          to link it.
        </p>
      ) : (
        <div className="attach-booking-form">
          <Select
            label="Public itinerary"
            name="linkedItinerary"
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
            disabled={busy}
          >
            <option value="">Choose an itinerary…</option>
            {options.map((o) => (
              <option key={o._id} value={o._id}>
                {o.title}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            onClick={() => void link()}
            disabled={busy || !choice || choice === current?.id}
          >
            {busy ? "Saving…" : current ? "Change link" : "Link itinerary"}
          </Button>
        </div>
      )}
      {current && (
        <div className="actions">
          <button
            type="button"
            className="danger-button"
            disabled={busy}
            onClick={() => {
              setError("");
              setConfirmRemove(true);
            }}
          >
            Remove link
          </button>
        </div>
      )}
      {confirmRemove && (
        <ConfirmDialog
          title="Remove the itinerary link?"
          busy={busy}
          error={error}
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() => void unlink()}
        >
          <p>The card for “{current?.title}” will no longer appear under this story.</p>
        </ConfirmDialog>
      )}
    </fieldset>
  );
}

/** The public card under a story; rendered on the server from the post payload. */
export function ItineraryCard({ itinerary }: { itinerary: { id: string; title: string } }) {
  return (
    <aside className="blog-itinerary-card" aria-label="Linked itinerary">
      <span className="section-kicker">TRIP ITINERARY</span>
      <h2>{itinerary.title}</h2>
      <Link className="button button-small" href={`/itineraries/${itinerary.id}`} prefetch={false}>
        View the itinerary
      </Link>
    </aside>
  );
}
