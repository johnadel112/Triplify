"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  blog,
  chronologicalComments,
  type Comment,
  type Page,
  type PublicPost,
} from "@/lib/blog";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import {
  ConfirmDialog,
  Dialog,
  EmptyState,
  Notice,
  Pagination,
  Skeleton,
} from "@/components/ui";
import { countLabel, dateLabel } from "./public";
function ReportForm({
  type,
  id,
  onClose,
}: {
  type: "POST" | "COMMENT";
  id: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current || notice) return;
    const value = reason.trim();
    if (value.length < 3 || value.length > 1000) {
      setError("Provide a reason of 3–1,000 characters.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await blog.report(type, id, value);
      setNotice(
        "Report submitted. Thank you for helping keep our community safe.",
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 409)
        setNotice("You have already reported this item.");
      else
        setError(
          e instanceof ApiError
            ? e.message
            : "Could not submit your report. Try again.",
        );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <Dialog
      title={`Report ${type.toLowerCase()}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {notice ? (
        <>
          <Notice>{notice}</Notice>
          <button onClick={onClose}>Done</button>
        </>
      ) : (
        <form className="blog-stack" onSubmit={submit} noValidate>
          <label className="field">
            Reason
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              disabled={busy}
              aria-invalid={!!error}
            />
          </label>
          <Notice error>{error}</Notice>
          <button className="button" disabled={busy}>
            {busy ? "Submitting…" : "Submit report"}
          </button>
        </form>
      )}
    </Dialog>
  );
}
export function PostInteractions({ post }: { post: PublicPost }) {
  const { user, loading, sessionError } = useAuth();
  const router = useRouter();
  const active =
    !!user &&
    user.role === "USER" &&
    user.status === "ACTIVE" &&
    !user.mustChangePassword &&
    !sessionError;
  const [likedState, setLikedState] = useState<{
    userId: string;
    postId: string;
    liked?: boolean;
    error?: string;
  } | null>(null);
  const userId = user?.id;
  const likeStatus =
    likedState?.userId === userId && likedState?.postId === post.id
      ? likedState
      : undefined;
  const liked = likeStatus?.liked;
  const [likeRevision, setLikeRevision] = useState(0);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState("");
  const likeLock = useRef(false);
  const [page, setPage] = useState<number | "latest">(1);
  const [revision, setRevision] = useState(0);
  const [resource, setResource] = useState<{
    page: number | "latest";
    revision: number;
    data?: Page<Comment>;
    error?: string;
  }>({ page: 0, revision: -1 });
  const current =
    resource.page === page && resource.revision === revision
      ? resource
      : undefined;
  const [content, setContent] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    content: string;
  } | null>(null);
  const [deleting, setDeleting] = useState<Comment | null>(null);
  const [report, setReport] = useState<{
    type: "POST" | "COMMENT";
    id: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const commentLock = useRef(false);
  const reload = () => setRevision((x) => x + 1);
  useEffect(() => {
    const controller = new AbortController();
    chronologicalComments(post.id, page, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResource({ page, revision, data });
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setResource({
            page,
            revision,
            error:
              e instanceof ApiError ? e.message : "Could not load comments.",
          });
      });
    return () => controller.abort();
  }, [post.id, page, revision]);
  useEffect(() => {
    if (!active || !userId) return;
    const controller = new AbortController();

    blog.viewerState(post.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setLikedState({ userId, postId: post.id, liked: result.liked });
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setLikedState({
            userId,
            postId: post.id,
            error: e instanceof ApiError
              ? e.message
              : "Could not load your like status.",
          });
        }
      });

    return () => controller.abort();
  }, [active, userId, post.id, likeRevision]);

  async function like() {
    if (!active || !user || likeLock.current || liked === undefined) return;
    likeLock.current = true;
    setLikeBusy(true);
    setLikeError("");
    try {
      const result = await blog.toggleLike(post.id);
      setLikedState((previous) =>
        previous?.userId === user.id && previous.postId === post.id
          ? { userId: user.id, postId: post.id, liked: result.liked }
          : previous,
      );
      setLikeCount((n) => Math.max(0, n + (result.liked ? 1 : -1)));
      try {
        const refreshed = await blog.detail(post.id);
        setLikeCount(refreshed.likeCount);
      } catch {
        setLikeError(
          "Like updated, but the current count could not be refreshed.",
        );
      }
      router.refresh();
    } catch (e) {
      setLikeError(
        e instanceof ApiError ? e.message : "Unable to update like. Try again.",
      );
    } finally {
      setLikeBusy(false);
      likeLock.current = false;
    }
  }
  async function saveComment(e: FormEvent) {
    e.preventDefault();
    if (!active || commentLock.current) return;
    const value = (editing?.content ?? content).trim();
    if (!value || value.length > 500) {
      setError("Comments must contain 1–500 characters.");
      return;
    }
    commentLock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (editing) {
        await blog.editComment(editing.id, value);
        setEditing(null);
        setNotice("Comment updated.");
      } else {
        await blog.addComment(post.id, value);
        setContent("");
        setPage("latest");
        setNotice("Comment added.");
      }
      reload();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save comment.");
    } finally {
      setBusy(false);
      commentLock.current = false;
    }
  }
  async function deleteComment() {
    if (!active || !deleting || commentLock.current) return;
    commentLock.current = true;
    setBusy(true);
    setError("");
    try {
      await blog.removeComment(deleting.id);
      setDeleting(null);
      setNotice("Comment deleted.");
      reload();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to delete comment.");
    } finally {
      setBusy(false);
      commentLock.current = false;
    }
  }
  return (
    <section className="blog-discussion blog-stack">
      <h2>Join the conversation</h2>
      <div className="actions">
        <span>{countLabel(likeCount, "like")}</span>
        {current?.data && <span>{countLabel(current.data.total, "comment")}</span>}
        {active && (
          <>
            <button
              disabled={likeBusy || liked === undefined}
              aria-pressed={liked}
              onClick={() => void like()}
            >
              {likeBusy
                ? "Updating…"
                : liked === true
                  ? "Unlike"
                  : liked === false
                    ? "Like"
                    : "Checking like status…"}
            </button>
            <button onClick={() => setReport({ type: "POST", id: post.id })}>
              Report post
            </button>
          </>
        )}
      </div>
      {active && liked === undefined && (
        <>
          {likeStatus?.error ? (
            <>
              <Notice error>{likeStatus.error}</Notice>
              <button onClick={() => {
                setLikedState(null);
                setLikeRevision((value) => value + 1);
              }}>
                Retry like status
              </button>
            </>
          ) : (
            <small>Loading your like status…</small>
          )}
        </>
      )}
      <Notice error>{likeError}</Notice>
      {loading ? (
        <p>Checking sign-in…</p>
      ) : !user ? (
        <p>
          <Link
            className="text-link"
            href={`/login?next=${encodeURIComponent(`/blog/${post.id}`)}`}
          >
            Sign in
          </Link>{" "}
          to like, comment or report.
        </p>
      ) : !active ? (
        <p>Community interactions require an active traveler account.</p>
      ) : null}
      <Notice>{notice}</Notice>
      {active && !editing && (
        <form className="blog-stack" onSubmit={saveComment} noValidate>
          <label className="field">
            Write a comment
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={500}
              disabled={busy}
              aria-invalid={!!error}
            />
          </label>
          <Notice error={!deleting}>{!deleting ? error : ""}</Notice>
          <button type="submit" className="button" disabled={busy}>
            Post comment
          </button>
        </form>
      )}
      {!current ? (
        <Skeleton />
      ) : current.error ? (
        <>
          <Notice error>{current.error}</Notice>
          <button onClick={reload}>Retry comments</button>
        </>
      ) : current.data?.items.length ? (
        <>
          <div className="blog-stack">
            {current.data.items.map((comment) => (
              <article key={comment.id} className="blog-card">
                <p className="blog-meta">
                  {comment.author.name} · {dateLabel(comment.createdAt)}
                </p>
                {editing?.id === comment.id && active ? (
                  <form
                    onSubmit={saveComment}
                    className="blog-stack"
                    noValidate
                  >
                    <label className="field">
                      Edit comment
                      <textarea
                        aria-invalid={!!error}
                        aria-describedby={
                          error ? "edit-comment-error" : undefined
                        }
                        value={editing.content}
                        onChange={(e) =>
                          setEditing({
                            id: comment.id,
                            content: e.target.value,
                          })
                        }
                        maxLength={500}
                        disabled={busy}
                      />
                    </label>
                    <div id="edit-comment-error">
                      <Notice error>{error}</Notice>
                    </div>
                    <div className="actions">
                      <button disabled={busy} className="button">
                        Save comment
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditing(null);
                          setError("");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="blog-body">{comment.content}</p>
                    {active && (
                      <div className="actions">
                        {user?.id === comment.author.id && (
                          <>
                            <button
                              disabled={busy}
                              onClick={() => {
                                setEditing({
                                  id: comment.id,
                                  content: comment.content,
                                });
                                setError("");
                              }}
                            >
                              Edit comment
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => {
                                setDeleting(comment);
                                setError("");
                              }}
                            >
                              Delete comment
                            </button>
                          </>
                        )}
                        <button
                          onClick={() =>
                            setReport({ type: "COMMENT", id: comment.id })
                          }
                        >
                          Report comment
                        </button>
                      </div>
                    )}
                  </>
                )}
              </article>
            ))}
          </div>
          <Pagination
            page={current.data.page}
            pageCount={current.data.pageCount}
            onChange={(p) => {
              setEditing(null);
              setError("");
              setPage(p);
            }}
          />
        </>
      ) : (
        <EmptyState>No comments yet. Start the conversation.</EmptyState>
      )}
      {deleting && active && (
        <ConfirmDialog
          title="Delete comment?"
          busy={busy}
          error={error}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void deleteComment()}
        >
          <p>This comment will be deleted permanently.</p>
        </ConfirmDialog>
      )}
      {report && active && (
        <ReportForm
          type={report.type}
          id={report.id}
          onClose={() => setReport(null)}
        />
      )}
    </section>
  );
}
