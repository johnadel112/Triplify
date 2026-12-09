"use client";

import { useEffect } from "react";
import { RouteErrorPanel } from "@/components/route-states";

export default function SectionError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <RouteErrorPanel
      title="Your account page could not be loaded"
      message="Nothing was changed. Try again, or go back to your account overview."
      retry={retry}
      back={{ href: "/account", label: "Account overview" }}
      frame="none"
    />
  );
}
