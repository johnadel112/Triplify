/**
 * The NestJS backend's origin, from BACKEND_API_URL (server-side only).
 * Accepts the forms people paste into hosting dashboards: a bare host gets
 * https:// ("api.example.com"), and a trailing slash or /api is dropped,
 * because callers append /api themselves.
 */
export function backendUrl(value = process.env.BACKEND_API_URL): string {
  const raw = value?.trim() || "http://localhost:3000";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "").replace(/\/api$/i, "");
}
