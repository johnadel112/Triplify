"use client";
import Link from "next/link";
import { useAuth } from "./auth-provider";
import { usePathname } from "next/navigation";
const links = [
  ["/account", "Overview"],
  ["/account/profile", "Profile settings"],
  ["/account/security", "Security settings"],
  ["/account/settings", "Account controls"],
  ["/account/itineraries", "My itineraries"],
  ["/bookings", "My bookings"],
  ["/notifications", "Notifications"],
] as const;
export function AccountNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const accountLinks =
    user?.role === "USER"
      ? [...links, ["/account/favourites", "Favourites"] as const, ["/account/blog", "My posts"] as const]
      : links;
  return (
    <nav className="account-nav" aria-label="Account settings">
      {accountLinks.map(([href, label]) => (
        <Link
          href={href}
          className={(pathname === href || ((href === "/account/blog" || href === "/account/itineraries") && pathname.startsWith(`${href}/`))) ? "active" : ""}
          aria-current={pathname === href ? "page" : undefined}
          key={href}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
