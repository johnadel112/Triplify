import Link from "next/link";
import type { BlogImage, PostSummary } from "@/lib/blog";
export function dateLabel(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(new Date(value))
    : "—";
}
/** "1 like", "3 likes": singular or plural count label. */
export function countLabel(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
export function safeMedia(url: string) {
  return /^\/api\/blog\/media\/[0-9a-f-]{36}\.(jpg|png)$/i.test(url)
    ? url
    : null;
}
export function Media({ images }: { images: BlogImage[] }) {
  return (
    <div className="blog-media">
      {images.map((image) => {
        const url = safeMedia(image.url);
        // Direct same-origin media requests recheck visibility; no Next image optimization cache.
        return url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={image.id}
            src={url}
            alt={image.originalName}
            loading="lazy"
          />
        ) : null;
      })}
    </div>
  );
}
export function Tags({ tags }: { tags: string[] }) {
  return (
    <div className="blog-tags">
      {tags.map((tag) => (
        <Link
          key={tag}
          href={`/blog?tag=${encodeURIComponent(tag)}`}
          prefetch={false}
        >
          #{tag}
        </Link>
      ))}
    </div>
  );
}
export function PostCard({ post }: { post: PostSummary }) {
  return (
    <article className="blog-card">
      <Media images={post.images.slice(0, 1)} />
      <p className="blog-meta">
        <Link
          className="text-link"
          href={`/blog/authors/${post.author.id}`}
          prefetch={false}
        >
          {post.author.name}
        </Link>{" "}
        · {dateLabel(post.publishedAt)}
      </p>
      <h2>
        <Link href={`/blog/${post.id}`} prefetch={false}>
          {post.title}
        </Link>
      </h2>
      <p>{post.excerpt}</p>
      <Tags tags={post.tags} />
      <p className="blog-meta">
        {countLabel(post.likeCount, "like")} · {countLabel(post.commentCount, "comment")}
      </p>
      <Link className="text-link" href={`/blog/${post.id}`} prefetch={false}>
        Read story
      </Link>
    </article>
  );
}
export function LinkPages({
  page,
  count,
  href,
}: {
  page: number;
  count: number;
  href: (page: number) => string;
}) {
  return (
    <nav className="pagination" aria-label="Pagination">
      {page > 1 && (
        <Link
          className="button button-light"
          href={href(page - 1)}
          prefetch={false}
        >
          Previous
        </Link>
      )}
      <span>
        Page {page} of {Math.max(1, count)}
      </span>
      {page < count && (
        <Link
          className="button button-light"
          href={href(page + 1)}
          prefetch={false}
        >
          Next
        </Link>
      )}
    </nav>
  );
}
