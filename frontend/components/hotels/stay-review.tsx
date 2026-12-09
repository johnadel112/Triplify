"use client";

import { useState } from "react";
import { ConfirmDialog, Notice, Select, Textarea } from "@/components/ui";
import { ApiError, apiRequest, jsonBody } from "@/lib/api";
import type { HotelReview } from "@/lib/hotels";

/** HTL-23 review endpoints (create on the reservation; edit/delete by review id). */
const reviewsApi = {
  create: (bookingId: string, rating: number, text: string) =>
    apiRequest<HotelReview>(`/hotel-bookings/${encodeURIComponent(bookingId)}/review`, {
      method: "POST",
      ...jsonBody(text.trim() ? { rating, text: text.trim() } : { rating }),
    }),
  update: (reviewId: string, rating: number, text: string) =>
    apiRequest<HotelReview>(`/reviews/${encodeURIComponent(reviewId)}`, {
      method: "PATCH",
      ...jsonBody({ rating, text: text.trim() }),
    }),
  remove: (reviewId: string) =>
    apiRequest<unknown>(`/reviews/${encodeURIComponent(reviewId)}`, { method: "DELETE" }),
};

/** HTL-23: one rating (1–5) and optional review (max 1000 characters) per completed stay. */
export function StayReview({
  bookingId,
  review,
  onChanged,
}: {
  bookingId: string;
  review: HotelReview | null;
  onChanged(): void;
}) {
  const [editing, setEditing] = useState(!review);
  const [rating, setRating] = useState(review?.rating ?? 5);
  const [text, setText] = useState(review?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (text.length > 1000) {
      setError("Reviews can be at most 1000 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (review) await reviewsApi.update(review.id, rating, text);
      else await reviewsApi.create(bookingId, rating, text);
      setEditing(false);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save your review.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!review) return;
    setBusy(true);
    setError("");
    try {
      await reviewsApi.remove(review.id);
      setConfirmDelete(false);
      setText("");
      setRating(5);
      setEditing(true);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not delete your review.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card-panel" aria-labelledby="stay-review-heading">
      <h2 id="stay-review-heading">{review ? "Your review" : "Review your stay"}</h2>
      {review && !editing ? (
        <>
          <p aria-label={`${review.rating} out of 5`} className="hotel-stars">
            {"★".repeat(review.rating)}
            {"☆".repeat(5 - review.rating)}
          </p>
          {review.text && <p>{review.text}</p>}
          {review.moderatorReply && (
            <p className="hotel-review-reply">Reply from the hotel: {review.moderatorReply.text}</p>
          )}
          <div className="actions">
            <button type="button" onClick={() => setEditing(true)}>
              Edit review
            </button>
            <button type="button" className="link-button" onClick={() => setConfirmDelete(true)}>
              Delete review
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={save} aria-label="Hotel review">
          <Select label="Rating" value={rating} onChange={(e) => setRating(Number(e.target.value))}>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} — {["", "Poor", "Fair", "Good", "Very good", "Excellent"][n]}
              </option>
            ))}
          </Select>
          <Textarea label="Review (optional)" maxLength={1000} rows={4} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="field-hint">{1000 - text.length} characters left</p>
          <div className="actions">
            {review && (
              <button type="button" onClick={() => setEditing(false)} disabled={busy}>
                Cancel
              </button>
            )}
            <button type="submit" className="button" disabled={busy}>
              {busy ? "Saving…" : review ? "Save changes" : "Submit review"}
            </button>
          </div>
        </form>
      )}
      <Notice error>{error}</Notice>
      {confirmDelete && (
        <ConfirmDialog title="Delete your review?" busy={busy} error={error} onCancel={() => setConfirmDelete(false)} onConfirm={remove}>
          <p>Your rating and review will be removed from the hotel page. You can write a new one afterwards.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
