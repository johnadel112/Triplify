"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/bookings";
import { HotelReview, HotelReviewsResponse, hotelsApi } from "@/lib/hotels";
import { formatAverage, REPLY_MAX, replyProblem, reviewRepliesApi } from "@/lib/review-replies";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Notice,
  Pagination,
  Skeleton,
  Textarea,
  Toast,
} from "@/components/ui";

/** HTL-26: guests' reviews of the assigned hotel, with the moderator's public reply. */
export default function HotelReviewsPage() {
  const { user } = useAuth();
  const hotelId = user?.providerId;
  const [page, setPage] = useState(1);
  const [data, setData] = useState<HotelReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [removing, setRemoving] = useState<HotelReview | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");

  useEffect(() => {
    if (!hotelId) return;
    const controller = new AbortController();
    hotelsApi
      .listReviews(hotelId, page, controller.signal)
      .then((res) => {
        setData(res);
        setError("");
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof ApiError ? err.message : "Reviews could not be loaded.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [hotelId, page]);

  function updateReply(reviewId: string, reply: HotelReview["moderatorReply"]) {
    setData((d) =>
      d ? { ...d, items: d.items.map((r) => (r.id === reviewId ? { ...r, moderatorReply: reply } : r)) } : d,
    );
  }

  async function confirmRemove() {
    if (!removing) return;
    setRemoveBusy(true);
    setRemoveError("");
    try {
      await reviewRepliesApi.remove(removing.id);
      updateReply(removing.id, null);
      setRemoving(null);
      setToast("Reply deleted.");
    } catch (err) {
      setRemoveError(err instanceof ApiError ? err.message : "The reply could not be deleted.");
    } finally {
      setRemoveBusy(false);
    }
  }

  if (!hotelId) return null;

  return (
    <>
      <span className="section-kicker">GUEST REVIEWS</span>
      <h1>Reviews</h1>
      <p className="lede">
        Reply to guests publicly. Your reply appears under the review on the hotel page.
      </p>
      {data && (
        <p className="review-summary">
          <strong>{formatAverage(data.averageRating)}</strong> average from {data.ratingCount}{" "}
          {data.ratingCount === 1 ? "rating" : "ratings"}
        </p>
      )}
      <Notice error>{error}</Notice>

      {loading ? (
        <Skeleton />
      ) : !data || data.items.length === 0 ? (
        <EmptyState>No guest reviews yet. Reviews appear here after guests complete a stay.</EmptyState>
      ) : (
        <>
          <ol className="moderator-reviews">
            {data.items.map((review) => (
              <ReviewItem
                key={review.id}
                review={review}
                onSaved={(reply, edited) => {
                  updateReply(review.id, reply);
                  setToast(edited ? "Reply updated." : "Reply published.");
                }}
                onDelete={() => {
                  setRemoveError("");
                  setRemoving(review);
                }}
              />
            ))}
          </ol>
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
          title="Delete your reply?"
          busy={removeBusy}
          error={removeError}
          onCancel={() => setRemoving(null)}
          onConfirm={confirmRemove}
        >
          <p>
            Your reply to {removing.author.name}&rsquo;s review will be removed from the hotel page.
            The review itself stays.
          </p>
        </ConfirmDialog>
      )}
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}

function ReviewItem({
  review,
  onSaved,
  onDelete,
}: {
  review: HotelReview;
  onSaved(reply: HotelReview["moderatorReply"], edited: boolean): void;
  onDelete(): void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const reply = review.moderatorReply;
  const problem = replyProblem(text);

  function startEditing() {
    setText(reply?.text ?? "");
    setTouched(false);
    setError("");
    setEditing(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (problem || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await reviewRepliesApi.save(review.id, text);
      onSaved(res.reply, Boolean(reply));
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The reply could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="moderator-review">
      <header>
        <strong>{review.author.name}</strong>
        <span className="review-stars" aria-label={`${review.rating} out of 5`}>
          {"★".repeat(review.rating)}
          <span aria-hidden="true" className="review-stars-empty">
            {"★".repeat(Math.max(0, 5 - review.rating))}
          </span>
        </span>
        <time dateTime={review.createdAt}>{formatDateTime(review.createdAt)}</time>
      </header>
      {review.text ? <p>{review.text}</p> : <p className="muted-copy">Rating only, no written review.</p>}

      {editing ? (
        <form className="review-reply-form" onSubmit={save} noValidate>
          <Textarea
            label={reply ? "Edit your reply" : "Your reply"}
            name={`reply-${review.id}`}
            rows={4}
            maxLength={REPLY_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={touched && Boolean(problem)}
          />
          <p className="field-hint">
            {text.length}/{REPLY_MAX}
          </p>
          {touched && problem && <p className="field-error">{problem}</p>}
          <Notice error>{error}</Notice>
          <div className="review-reply-actions">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : reply ? "Save changes" : "Publish reply"}
            </Button>
            <button type="button" className="button button-light" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : reply ? (
        <div className="review-reply">
          <span className="section-kicker">YOUR REPLY</span>
          <p>{reply.text}</p>
          <p className="muted-copy">Updated {formatDateTime(reply.updatedAt)}</p>
          <div className="review-reply-actions">
            <button type="button" className="button button-light button-small" onClick={startEditing}>
              Edit reply
            </button>
            <button type="button" className="button button-small danger-button" onClick={onDelete}>
              Delete reply
            </button>
          </div>
        </div>
      ) : (
        <div className="review-reply-actions">
          <button type="button" className="button button-small" onClick={startEditing}>
            Reply
          </button>
        </div>
      )}
    </li>
  );
}
