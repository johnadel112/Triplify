"use client";

import { useEffect } from "react";
import { RouteErrorPanel } from "@/components/route-states";

export default function SectionError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <RouteErrorPanel
      title="This itinerary could not be loaded"
      message="Public itineraries are unavailable right now. Try again in a moment."
      retry={retry}
      back={{ href: "/itineraries", label: "All public itineraries" }}
      frame="page"
    />
  );
}
