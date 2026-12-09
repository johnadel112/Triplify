"use client";

import { useEffect } from "react";
import { RouteErrorPanel } from "@/components/route-states";

export default function SectionError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <RouteErrorPanel
      title="This dashboard page could not be loaded"
      message="Nothing was changed. Try again, and check the latest data before repeating an action."
      retry={retry}
      back={{ href: "/dashboard", label: "Dashboard" }}
      frame="none"
    />
  );
}
