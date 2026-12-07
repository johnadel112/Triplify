import Link from "next/link";
import { publicBlog, publicQuery, parsePage } from "@/lib/blog-server";
import { LinkPages, PostCard } from "@/components/blog/public";
import { EmptyState, PageContainer } from "@/components/ui";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Travel community",
  description:
    "Discover stories and travel experiences shared by Triplify travelers.",
};
export default async function BlogPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    tag?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const tag = typeof params.tag === "string" ? params.tag.slice(0, 30) : "";
  const page = parsePage(
    typeof params.page === "string" ? params.page : undefined,
  );
  const result = await publicBlog.list({ q, tag, page });
  return (
    <PageContainer>
      <header className="blog-heading">
        <span className="section-kicker">THE TRIPLIFY COMMUNITY</span>
        <h1>Stories worth sharing.</h1>
        <p>Discover journeys, ideas and experiences from fellow travelers.</p>
        <Link className="button" href="/account/blog/new">
          Write a story
        </Link>{" "}
        <Link className="text-link" href="/account/blog">
          My posts
        </Link>
      </header>
      <form method="get" action="/blog" className="blog-filters">
        <label className="field">
          Search stories
          <input
            name="q"
            maxLength={100}
            defaultValue={q}
            placeholder="Title, tag or author"
          />
        </label>
        <label className="field">
          Tag
          <input
            name="tag"
            maxLength={30}
            defaultValue={tag}
            placeholder="e.g. Egypt"
          />
        </label>
        <button className="button" type="submit">
          Search
        </button>
        <Link href="/blog" className="text-link">
          Clear
        </Link>
      </form>
      <p>
        {result.total} published {result.total === 1 ? "story" : "stories"}
      </p>
      {result.items.length ? (
        <div className="blog-grid">
          {result.items.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      ) : (
        <EmptyState>No published posts match your search.</EmptyState>
      )}
      <LinkPages
        page={result.page}
        count={result.pageCount}
        href={(p) => `/blog${publicQuery({ q, tag, page: p })}`}
      />
    </PageContainer>
  );
}
