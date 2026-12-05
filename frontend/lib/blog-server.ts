import "server-only";
import type { AuthorPage, Page, PostSummary, PublicPost } from "./blog";
export class PublicBlogError extends Error {
  constructor(public status: number) {
    super(
      status === 404
        ? "Content not found."
        : "Unable to load the community. Please try again.",
    );
  }
}
export async function publicBlogRequest<T>(path: string): Promise<T> {
  const base = (process.env.BACKEND_API_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );
  const response = await fetch(`${base}/api${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new PublicBlogError(response.status);
  return response.json() as Promise<T>;
}
export function parsePage(value?: string): number {
  return value && /^\d+$/.test(value)
    ? Math.max(1, Math.min(100000, Number(value)))
    : 1;
}
export function publicQuery(filters: {
  q?: string;
  tag?: string;
  page?: number;
}) {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim().slice(0, 100));
  if (filters.tag?.trim()) params.set("tag", filters.tag.trim().slice(0, 30));
  if (filters.page && filters.page > 1)
    params.set("page", String(filters.page));
  return params.size ? `?${params}` : "";
}
export const publicBlog = {
  list: (filters: { q?: string; tag?: string; page?: number }) =>
    publicBlogRequest<Page<PostSummary>>(`/blog/posts${publicQuery(filters)}`),
  post: (id: string) =>
    publicBlogRequest<PublicPost>(`/blog/posts/${encodeURIComponent(id)}`),
  author: (id: string, page: number) =>
    publicBlogRequest<AuthorPage>(
      `/blog/authors/${encodeURIComponent(id)}${publicQuery({ page })}`,
    ),
};
