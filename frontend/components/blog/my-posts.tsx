"use client";
import Link from "next/link";
import { useState } from "react";
import { blog, type OwnedPost, type Page, type PostStatus } from "@/lib/blog";
import { ApiError } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  Notice,
  Pagination,
  Select,
  Skeleton,
} from "@/components/ui";
import { countLabel, dateLabel } from "./public";
export function MyPosts() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<PostStatus | "">("");
  const [target, setTarget] = useState<OwnedPost | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const resource = useResource<Page<OwnedPost>>(
    `/blog/posts/mine?page=${page}${status ? `&status=${status}` : ""}`,
  );
  async function remove() {
    if (!target || busy) return;
    setBusy(true);
    setError("");
    try {
      await blog.remove(target.id);
      setTarget(null);
      setNotice("Post deleted.");
      if (resource.data?.items.length === 1 && page > 1) setPage(page - 1);
      else resource.reload();
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : "Unable to delete the post. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="blog-stack">
      <div className="blog-heading">
        <span className="section-kicker">YOUR COMMUNITY</span>
        <h2>My posts</h2>
        <p>
          Manage drafts and published stories. Moderated posts may remain
          unavailable publicly.
        </p>
        <Link className="button" href="/account/blog/new">
          Write a story
        </Link>
      </div>
      <Select
        label="Status"
        value={status}
        onChange={(e) => {
          setStatus(e.target.value as PostStatus | "");
          setPage(1);
        }}
      >
        <option value="">All posts</option>
        <option value="DRAFT">Drafts</option>
        <option value="PUBLISHED">Published</option>
      </Select>
      <Notice>{notice}</Notice>
      {resource.loading ? (
        <Skeleton />
      ) : resource.error ? (
        <div>
          <Notice error>{resource.error}</Notice>
          <button onClick={resource.reload}>Try again</button>
        </div>
      ) : resource.data?.items.length ? (
        <>
          <div className="blog-stack">
            {resource.data.items.map((post) => (
              <article className="blog-card" key={post.id}>
                <Badge>
                  {post.status === "DRAFT"
                    ? "Draft"
                    : post.hidden
                      ? "Hidden by a moderator"
                      : "Published"}
                </Badge>
                <h3>{post.title}</h3>
                <p>
                  {dateLabel(post.createdAt)} · {countLabel(post.likeCount, "like")} ·{" "}
                  {countLabel(post.commentCount, "comment")}
                </p>
                <div className="actions">
                  <Link
                    className="button button-small"
                    href={`/account/blog/${post.id}/edit`}
                  >
                    Edit
                  </Link>
                  {post.status === "PUBLISHED" && !post.hidden && (
                    <Link
                      className="text-link"
                      href={`/blog/${post.id}`}
                      prefetch={false}
                    >
                      View public post
                    </Link>
                  )}
                  <button
                    onClick={() => {
                      setError("");
                      setTarget(post);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
          <Pagination
            page={page}
            pageCount={resource.data.pageCount}
            onChange={setPage}
          />
        </>
      ) : (
        <EmptyState>
          No posts match this filter. Start a story whenever you are ready.
        </EmptyState>
      )}
      {target && (
        <ConfirmDialog
          title="Delete post?"
          busy={busy}
          error={error}
          onCancel={() => setTarget(null)}
          onConfirm={() => void remove()}
        >
          <p>
            “{target.title}” and its associated comments and likes will be
            deleted permanently.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
