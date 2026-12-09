// Signed-in pages are rendered per request: the notification centre show the current
// user's data, so nothing here is prerendered or cached. Route segment config
// must live in a server file, which the client pages below cannot provide.
export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
