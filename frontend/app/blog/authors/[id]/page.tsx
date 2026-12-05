import { notFound } from "next/navigation";
import Link from "next/link";
import { parsePage, publicBlog, PublicBlogError } from "@/lib/blog-server";
import { dateLabel, LinkPages, PostCard } from "@/components/blog/public";
import { PageContainer, EmptyState } from "@/components/ui";
export const dynamic = "force-dynamic";
async function getAuthor(id: string, page: number) {
  if (!/^[0-9a-f]{24}$/i.test(id)) notFound();
  try {
    return await publicBlog.author(id, page);
  } catch (e) {
    if (e instanceof PublicBlogError && e.status === 404) notFound();
    throw e;
  }
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{
    id: string;
  }>;
}) {
  const { author } = await getAuthor((await params).id, 1);
  return { title: `${author.name} — Travel stories` };
}
export default async function AuthorPage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    page?: string;
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const page = parsePage(
    typeof query.page === "string" ? query.page : undefined,
  );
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
              <h3>{item.title}</h3>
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
        href={(p) => `/blog/authors/${id}?page=${p}`}
      />
    </PageContainer>
  );
}
