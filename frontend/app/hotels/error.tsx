"use client";

import { useEffect } from "react";
import { RouteErrorPanel } from "@/components/route-states";

export default function SectionError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <RouteErrorPanel
      title="Hotels could not be loaded"
      message="The hotel service did not answer. Try again; your search is kept in the address bar."
      retry={retry}
      back={{ href: "/hotels", label: "New hotel search" }}
      frame="dusk-hotels"
    />
  );
}
