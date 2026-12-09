import { revalidatePath } from "next/cache";
import { isPublicPageRefresh } from "@/lib/revalidate";

/*
 * On-demand ISR refresh (docs/RENDERING.md). The browser calls this after a
 * change it has just made to public content (publishing or hiding a story,
 * making an itinerary private, editing a hotel), so the cached page is
 * rendered again on its next visit instead of staying stale, or a stale
 * 404, for the whole revalidate window. It only marks pages as stale and
 * reveals nothing, so it needs no session; the CSRF header keeps other
 * sites from calling it.
 */
export async function POST(request: Request) {
  if (request.headers.get("X-Triplify-CSRF") !== "1") {
    return Response.json({ message: "Missing CSRF header" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  if (!isPublicPageRefresh(body)) {
    return Response.json({ message: "Expected { kind, id }" }, { status: 400 });
  }
  const { kind, id } = body;
  if (kind === "blog") {
    revalidatePath(`/blog/${id}`);
    revalidatePath("/blog/authors/[id]", "page");
    revalidatePath("/blog/authors/[id]/page/[page]", "page");
  } else if (kind === "itinerary") {
    revalidatePath(`/itineraries/${id}`);
    revalidatePath("/blog/authors/[id]", "page");
    revalidatePath("/blog/authors/[id]/page/[page]", "page");
  } else {
    revalidatePath(`/hotels/${id}`);
  }
  return new Response(null, { status: 204 });
}
