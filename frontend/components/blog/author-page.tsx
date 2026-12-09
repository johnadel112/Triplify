import { cache } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { publicBlog, PublicBlogError } from "@/lib/blog-server";
import { dateLabel, LinkPages, PostCard } from "@/components/blog/public";
import { EmptyState, PageContainer } from "@/components/ui";

/** Seconds between background regenerations of author pages (ISR). */
export const AUTHOR_REVALIDATE = 60;

export const getAuthor = cache(async (id: string, page: number) => {
  if (!/^[0-9a-f]{24}$/i.test(id)) notFound();
  try {
    return await publicBlog.author(id, page, AUTHOR_REVALIDATE);
  } catch (e) {
    if (e instanceof PublicBlogError && e.status === 404) notFound();
    throw e;
  }
});

export const authorHref = (id: string, page: number) =>
  page > 1 ? `/blog/authors/${id}/page/${page}` : `/blog/authors/${id}`;

export async function authorMetadata(id: string, page: number) {
  const { author, posts } = await getAuthor(id, page);
  const title = `${author.name} — Travel stories${page > 1 ? ` (page ${page})` : ""}`;
  const description = `${posts.total} published ${posts.total === 1 ? "story" : "stories"} and public itineraries by ${author.name} on Triplify.`;
  return { title, description, openGraph: { title, description, type: "profile" as const } };
}

/** A traveler's public profile: published stories and public itineraries. */
export async function AuthorPageView({ id, page }: { id: string; page: number }) {
  const data = await getAuthor(id, page);
  return (
    <PageContainer>
      <Link className="text-link" href="/blog" prefetch={false}>
        ← All stories
      </Link>
      <header className="blog-heading">
        <span className="section-kicker">TRAVELER PROFILE</span>
        <h1>{data.author.name}</h1>
        <p>Joined {dateLabel(data.author.joinedAt)}</p>
      </header>
      <h2>Published stories ({data.posts.total})</h2>
      {data.posts.items.length ? (
        <div className="blog-grid">
          {data.posts.items.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      ) : (
        <EmptyState>No published stories on this page.</EmptyState>
      )}
      <h2>Public itineraries ({data.publicItineraries.total})</h2>
      {data.publicItineraries.items.length ? (
        <div className="blog-grid">
          {data.publicItineraries.items.map((item) => (
            <article className="blog-card" key={item.id}>
              <h3>
                <Link className="text-link" href={`/itineraries/${item.id}`} prefetch={false}>
                  {item.title}
                </Link>
              </h3>
              <p>{item.description}</p>
              <p>
                {item.countries.join(", ")} · {dateLabel(item.startDate)}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState>No public itineraries on this page.</EmptyState>
      )}
      <LinkPages
        page={page}
        count={Math.max(data.posts.pageCount, data.publicItineraries.pageCount)}
        href={(p) => authorHref(id, p)}
      />
    </PageContainer>
  );
}
