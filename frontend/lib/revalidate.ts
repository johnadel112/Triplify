/** Public pages served with ISR that the app can refresh after changing them. */
export type PublicPageKind = "blog" | "itinerary" | "hotel";

export interface PublicPageRefresh {
  kind: PublicPageKind;
  id: string;
}

const KINDS: readonly string[] = ["blog", "itinerary", "hotel"];
const OBJECT_ID = /^[0-9a-f]{24}$/i;

export function isPublicPageRefresh(value: unknown): value is PublicPageRefresh {
  if (!value || typeof value !== "object") return false;
  const { kind, id } = value as Record<string, unknown>;
  return typeof kind === "string" && KINDS.includes(kind) && typeof id === "string" && OBJECT_ID.test(id);
}

/** Report targets whose content is shown on an ISR page. */
export function refreshForReportTarget(targetType: string, targetId: string): PublicPageRefresh | null {
  if (targetType === "POST") return { kind: "blog", id: targetId };
  if (targetType === "ITINERARY") return { kind: "itinerary", id: targetId };
  return null;
}

/** Ask the frontend server to re-render a cached public page on its next visit. Never throws. */
export function refreshPublicPage(kind: PublicPageKind, id: string): void {
  if (typeof window === "undefined" || !isPublicPageRefresh({ kind, id })) return;
  void fetch("/revalidate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Triplify-CSRF": "1" },
    body: JSON.stringify({ kind, id }),
    keepalive: true,
  }).catch(() => undefined);
}

/** Runs a change and, once it succeeds, refreshes the public page it affects. */
export async function thenRefresh<T>(change: Promise<T>, kind: PublicPageKind, id: string): Promise<T> {
  const result = await change;
  refreshPublicPage(kind, id);
  return result;
}
