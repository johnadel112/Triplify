import Link from "next/link";
import { StatusPanel } from "@/components/status-panel";

/**
 * Route-level loading and error states (loading.tsx / error.tsx), built on the
 * shared StatusPanel. `frame` adds the page wrapper for sections whose layout
 * does not already provide one.
 */
export type RouteFrame = "page" | "dusk-flights" | "dusk-hotels" | "none";

function Frame({ frame, children }: { frame: RouteFrame; children: React.ReactNode }) {
  if (frame === "none") return <>{children}</>;
  const page = <div className="container page-space">{children}</div>;
  if (frame === "dusk-flights") return <div className="dusk-theme flights-page">{page}</div>;
  if (frame === "dusk-hotels") return <div className="dusk-theme hotels-page">{page}</div>;
  return page;
}

export function RouteLoading({
  title,
  message = "Loading the latest details…",
  frame = "page",
}: {
  title: string;
  message?: string;
  frame?: RouteFrame;
}) {
  return (
    <Frame frame={frame}>
      <StatusPanel tone="loading" title={title} message={message} />
    </Frame>
  );
}

export function RouteErrorPanel({
  title,
  message,
  retry,
  back,
  frame = "page",
}: {
  title: string;
  message: string;
  retry: () => void;
  back?: { href: string; label: string };
  frame?: RouteFrame;
}) {
  return (
    <Frame frame={frame}>
      <StatusPanel
        tone="error"
        title={title}
        message={message}
        action={
          <div className="actions">
            <button className="button button-small" type="button" onClick={() => retry()}>
              Try again
            </button>
            {back && (
              <Link className="button button-small button-light" href={back.href}>
                {back.label}
              </Link>
            )}
          </div>
        }
      />
    </Frame>
  );
}
