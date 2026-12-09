"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function HomeSectionLink({
  section,
  children,
  onFollow,
}: {
  section: "destinations" | "flights" | "hotels";
  children: ReactNode;
  onFollow?: () => void;
}) {
  const pathname = usePathname();
  return (
    <Link
      href={`/#${section}`}
      onClick={onFollow}
      onNavigate={(event) => {
        if (pathname !== "/") return;
        event.preventDefault();
        window.location.hash = section;
        document.getElementById(section)?.scrollIntoView();
      }}
    >
      {children}
    </Link>
  );
}
