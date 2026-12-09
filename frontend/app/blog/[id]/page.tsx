import { notFound } from "next/navigation";
import Link from "next/link";
import { publicBlog, PublicBlogError } from "@/lib/blog-server";
import { Media, Tags, dateLabel } from "@/components/blog/public";
import { PostInteractions } from "@/components/blog/interactions";
import { ItineraryCard } from "@/components/blog/itinerary-link";
import { FavouriteButton } from "@/components/favourite-button";
import { PageContainer } from "@/components/ui";
export const dynamic = "force-dynamic";
async function getPost(id: string) {
  if (!/^[0-9a-f]{24}$/i.test(id)) notFound();
  try {
    return await publicBlog.post(id);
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
  const post = await getPost((await params).id);
  return { title: post.title, description: post.excerpt };
}
export default async function PostPage({
  params,
}: {
  params: Promise<{
    id: string;
  }>;
}) {
  const post = await getPost((await params).id);
  return (
    <PageContainer>
      <Link className="text-link" href="/blog" prefetch={false}>
        ← All stories
      </Link>
      <article className="blog-detail">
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
        <h1>{post.title}</h1>
        <FavouriteButton type="BLOG_POST" targetId={post.id} title={post.title} />
        <Tags tags={post.tags} />
        <Media images={post.images} />
        <div className="blog-body">{post.body}</div>
        {post.itinerary && <ItineraryCard itinerary={post.itinerary} />}
      </article>
      <PostInteractions key={post.id} post={post} />
    </PageContainer>
  );
}
