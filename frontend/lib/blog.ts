/** Blog/community browser API adapter; contracts checked against the supplied repository. */
import { thenRefresh } from "./revalidate";
import { apiRequest, jsonBody } from "./api";
export type PostStatus = "DRAFT" | "PUBLISHED";
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
  message?: string;
};
export type BlogAuthor = {
  id: string;
  name: string;
  joinedAt: string | null;
};
export type BlogImage = {
  id: string;
  url: string;
  originalName: string;
  mimeType: "image/jpeg" | "image/png";
};
export type PostSummary = {
  id: string;
  title: string;
  excerpt: string;
  tags: string[];
  images: BlogImage[];
  author: BlogAuthor;
  itinerary: {
    id: string;
    title: string;
  } | null;
  likeCount: number;
  commentCount: number;
  createdAt: string;
  publishedAt: string | null;
  updatedAt: string;
};
export type PublicPost = PostSummary & {
  body: string;
};
export type OwnedPost = PublicPost & {
  status: PostStatus;
  /** True when a moderator hid the post (GEN-10): it is no longer public. */
  hidden?: boolean;
};
export type Comment = {
  id: string;
  content: string;
  author: {
    id: string;
    name: string;
  };
  createdAt: string;
  updatedAt: string;
};
export type AuthorPage = {
  author: BlogAuthor;
  posts: Page<PostSummary>;
  publicItineraries: Page<{
    id: string;
    title: string;
    description: string | null;
    countries: string[];
    startDate: string;
    createdAt: string;
  }>;
};
export type PostInput = {
  title: string;
  body: string;
  status: PostStatus;
  tags: string[];
};
export const MAX_IMAGES = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const BLOG_PAGE_SIZE = 10;
function withQuery(
  path: string,
  input: Record<string, string | number | undefined>,
) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(input))
    if (value !== undefined && value !== "") q.set(key, String(value));
  return q.size ? `${path}?${q}` : path;
}
const postPath = (id: string) => `/blog/posts/${encodeURIComponent(id)}`;
const commentPath = (id: string) => `/blog/comments/${encodeURIComponent(id)}`;
const get = <T>(path: string, signal?: AbortSignal) =>
  apiRequest<T>(path, { signal });
const mutate = <T>(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
) =>
  apiRequest<T>(path, {
    method,
    ...(body === undefined ? {} : jsonBody(body)),
  });
export const blog = {
  list: (
    filters: {
      q?: string;
      tag?: string;
      page?: number;
    } = {},
    signal?: AbortSignal,
  ) => get<Page<PostSummary>>(withQuery("/blog/posts", filters), signal),
  detail: (id: string, signal?: AbortSignal) =>
    get<PublicPost>(postPath(id), signal),
  author: (id: string, page = 1, signal?: AbortSignal) =>
    get<AuthorPage>(
      withQuery(`/blog/authors/${encodeURIComponent(id)}`, { page }),
      signal,
    ),
  mine: (page = 1, status?: PostStatus, signal?: AbortSignal) =>
    get<Page<OwnedPost>>(
      withQuery("/blog/posts/mine", { page, status }),
      signal,
    ),
  create: (input: PostInput) => mutate<OwnedPost>("POST", "/blog/posts", input),
  // Changes to a post refresh its ISR page (docs/RENDERING.md).
  update: (id: string, input: Partial<PostInput>) =>
    thenRefresh(mutate<OwnedPost>("PATCH", postPath(id), input), "blog", id),
  remove: (id: string) =>
    thenRefresh(
      mutate<{
        deleted: boolean;
      }>("DELETE", postPath(id), { confirmation: true }),
      "blog",
      id,
    ),
  upload: (id: string, files: File[]) => {
    const form = new FormData();
    for (const file of files) form.append("images", file);
    return thenRefresh(
      apiRequest<OwnedPost>(`${postPath(id)}/images`, {
        method: "POST",
        body: form,
      }),
      "blog",
      id,
    );
  },
  removeImage: (id: string, imageId: string) =>
    thenRefresh(
      mutate<{
        removed: boolean;
        imageId: string;
      }>("DELETE", `${postPath(id)}/images/${encodeURIComponent(imageId)}`),
      "blog",
      id,
    ),
  comments: (id: string, page = 1, signal?: AbortSignal) =>
    get<Page<Comment>>(withQuery(`${postPath(id)}/comments`, { page }), signal),
  addComment: (id: string, content: string) =>
    mutate<unknown>("POST", `${postPath(id)}/comments`, { content }),
  editComment: (id: string, content: string) =>
    mutate<unknown>("PATCH", commentPath(id), { content }),
  removeComment: (id: string) => mutate<unknown>("DELETE", commentPath(id)),
  viewerState: (id: string, signal?: AbortSignal) =>
    get<{ liked: boolean }>(`${postPath(id)}/viewer-state`, signal),
  toggleLike: (id: string) =>
    mutate<{
      liked: boolean;
      message: string;
    }>("POST", `${postPath(id)}/like`),
  report: (targetType: "POST" | "COMMENT", targetId: string, reason: string) =>
    mutate<unknown>("POST", "/reports", { targetType, targetId, reason }),
};
/** The API pages from newest to oldest. Translate a ten-comment window before
 * reversing it, including windows that straddle two backend pages. */
export async function chronologicalComments(
  id: string,
  requestedPage: number | "latest",
  signal?: AbortSignal,
): Promise<Page<Comment>> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const first = await blog.comments(id, 1, signal);
    const lastPage = Math.max(1, first.pageCount);
    const page =
      requestedPage === "latest"
        ? lastPage
        : Math.max(1, Math.min(requestedPage, lastPage));
    if (!first.total) return { ...first, page, items: [] };

    const end = first.total - (page - 1) * BLOG_PAGE_SIZE;
    const start = Math.max(0, end - BLOG_PAGE_SIZE);
    const firstPage = Math.floor(start / BLOG_PAGE_SIZE) + 1;
    const last = Math.ceil(end / BLOG_PAGE_SIZE);
    const pages = await Promise.all(
      Array.from({ length: last - firstPage + 1 }, (_, index) => {
        const number = firstPage + index;
        return number === 1 ? first : blog.comments(id, number, signal);
      }),
    );
    const offset = start % BLOG_PAGE_SIZE;
    const items = pages
      .flatMap((part) => part.items)
      .slice(offset, offset + end - start);
    if (
      pages.every((part) => part.total === first.total) &&
      items.length === end - start &&
      new Set(items.map((item) => item.id)).size === items.length
    ) {
      return { ...first, page, items: items.reverse() };
    }
    // A comment was added, deleted or moderated between the reads.
  }
  throw new Error("The discussion changed while loading. Please retry.");
}

/** The public detail endpoint cannot load a draft. Keep owned results private and
 * abort on navigation; never use a public detail fallback for the editor. */
export async function findOwnedPost(
  id: string,
  signal?: AbortSignal,
): Promise<OwnedPost | null> {
  for (let page = 1; page <= 100000; page++) {
    if (signal?.aborted) throw signal.reason;
    const result = await blog.mine(page, undefined, signal);
    const post = result.items.find((item) => item.id === id);
    if (post) return post;
    if (page >= result.pageCount || !result.items.length) return null;
  }
  return null;
}
export function normalizePost(input: PostInput): PostInput {
  return {
    ...input,
    title: input.title.trim(),
    body: input.body.trim(),
    tags: input.tags.map((tag) => tag.trim().toLowerCase()),
  };
}
export function validatePost(
  input: PostInput,
): Partial<Record<keyof PostInput, string>> {
  const post = normalizePost(input);
  const errors: Partial<Record<keyof PostInput, string>> = {};
  if (!post.title || post.title.length > 150)
    errors.title = "Enter a title of 1–150 characters.";
  if (!post.body || post.body.length > 30000)
    errors.body = "Enter a post of 1–30,000 characters.";
  if (post.tags.length > 5 || post.tags.some((tag) => !tag || tag.length > 30))
    errors.tags = "Use up to five tags, each 1–30 characters.";
  else if (new Set(post.tags).size !== post.tags.length)
    errors.tags = "Duplicate tags are not allowed.";
  return errors;
}
export function validateImages(
  files: File[],
  savedCount: number,
): string | null {
  if (files.length + savedCount > MAX_IMAGES)
    return "A post can have at most five images.";
  for (const file of files) {
    if (!["image/jpeg", "image/png"].includes(file.type))
      return "Only JPG and PNG images are allowed.";
    if (file.size < 1 || file.size > MAX_IMAGE_BYTES)
      return "Each image must be non-empty and no larger than 5 MB.";
  }
  return null;
}
