"use client";
import { StatusPanel } from "@/components/status-panel";
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="container page-space">
      <StatusPanel
        tone="error"
        title="We hit some turbulence"
        message="This page could not be loaded. Try again, and review the latest status before repeating an action."
        action={
          <button className="button button-small" onClick={() => retry()}>
            Try again
          </button>
        }
      />
    </div>
  );
}
