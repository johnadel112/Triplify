"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  NOTIFICATIONS_UPDATED_EVENT,
  notificationsApi,
} from "@/lib/bookings";
import { useAuth } from "./auth-provider";
import { Notice } from "./ui";

export function SiteHeader() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await notificationsApi.unreadCount(signal);
      if (!signal?.aborted) setUnreadCount(res.count);
    } catch {
      // Unread badge is non-critical; ignore transient errors.
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    void notificationsApi
      .unreadCount(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setUnreadCount(res.count);
      })
      .catch(() => {});

    const onUpdated = () => void refreshUnreadCount();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshUnreadCount();
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user, pathname, refreshUnreadCount]);

  const displayedUnreadCount = user ? unreadCount : 0;

  const links = user
    ? [
        { href: "/", label: "Discover" },
        { href: "/bookings", label: "My bookings" },
        {
          href: "/notifications",
          label: "Notifications",
          badge: displayedUnreadCount,
        },
        { href: "/blog", label: "Community" },
        { href: "/account", label: "My account" },
        ...(user.role === "ADMIN"
          ? [{ href: "/admin", label: "Administration" }]
          : []),
        ...(["AIRLINE_MODERATOR", "HOTEL_MODERATOR"].includes(user.role)
          ? [
              {
                href: "/dashboard",
                label:
                  user.role === "AIRLINE_MODERATOR"
                    ? "Airline workspace"
                    : "Hotel workspace",
              },
            ]
          : []),
      ]
    : [
        { href: "/", label: "Discover" },
        { href: "/blog", label: "Community" },
        { href: "/login", label: "Sign in" },
      ];

  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await logout();
      setOpen(false);
      router.replace("/");
      router.refresh();
    } catch {
      setError("Sign out failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <header
      className="site-header"
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <div className="nav-wrap">
        <Link className="brand" href="/" aria-label="Triplify home">
          TRIPLIFY
          <span className="brand-rule" />
        </Link>
        <button
          className="menu-button"
          type="button"
          aria-expanded={open}
          aria-controls="main-navigation"
          onClick={() => setOpen(!open)}
        >
          Menu
        </button>
        <nav
          id="main-navigation"
          className={open ? "main-nav is-open" : "main-nav"}
          aria-label="Main navigation"
        >
          {links.map((link) => {
            const active =
              pathname === link.href ||
              (link.href !== "/" && pathname.startsWith(`${link.href}/`));
            return (
              <Link
                aria-current={active ? "page" : undefined}
                href={link.href}
                key={link.href}
                onClick={() => setOpen(false)}
              >
                {link.label}
                {"badge" in link && typeof link.badge === "number" && link.badge > 0 && (
                  <span
                    className="nav-unread-pill"
                    aria-label={`${link.badge} unread`}
                  >
                    {link.badge > 99 ? "99+" : link.badge}
                  </span>
                )}
              </Link>
            );
          })}
          {links.map((link) => (
            <Link
              aria-current={pathname === link.href ? "page" : undefined}
              href={link.href}
              prefetch={link.href === "/blog" ? false : undefined}
              key={link.href}
              onClick={() => setOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          {!loading && user && (
            <button className="nav-button" disabled={busy} onClick={signOut}>
              {busy ? "Signing out…" : "Sign out"}
            </button>
          )}
          {!loading && !user && (
            <Link
              className="button button-small"
              href="/register"
              onClick={() => setOpen(false)}
            >
              Join Triplify
            </Link>
          )}
        </nav>
      </div>
      <Notice error>{error}</Notice>
    </header>
  );
}
