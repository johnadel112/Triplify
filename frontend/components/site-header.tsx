"use client";
import { HomeSectionLink } from "./home-section-link";
import Link from "next/link";
import { BrandMark } from "./brand-mark";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { NOTIFICATIONS_UPDATED_EVENT, notificationsApi } from "@/lib/bookings";
import { useAuth } from "./auth-provider";
import { Notice } from "./ui";

export function SiteHeader() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const menu = useRef<HTMLButtonElement>(null);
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
  function closeMenu() {
    setOpen(false);
  }
  return (
    <header
      className="site-header"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          closeMenu();
          menu.current?.focus();
        }
      }}
    >
      <div className="nav-wrap">
        <Link className="brand" href="/" aria-label="Triplify home">
          <BrandMark />
          TRIPLIFY
        </Link>
        <button
          ref={menu}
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
          <div className="nav-discover">
            <HomeSectionLink section="destinations" onFollow={closeMenu}>
              Discover
            </HomeSectionLink>
            <HomeSectionLink section="flights" onFollow={closeMenu}>
              Flights
            </HomeSectionLink>
            <HomeSectionLink section="hotels" onFollow={closeMenu}>
              Hotels
            </HomeSectionLink>
          </div>
          <Link href="/blog" prefetch={false} onClick={closeMenu}>
            Community
          </Link>
          <div className="nav-account">
            {!loading && user ? (
              <>
                <Link href="/bookings" onClick={closeMenu}>
                  My bookings
                </Link>
                <Link href="/notifications" onClick={closeMenu}>
                  Notifications
                  {displayedUnreadCount > 0 && (
                    <span
                      className="nav-unread-pill"
                      aria-label={`${displayedUnreadCount} unread`}
                    >
                      {displayedUnreadCount > 99 ? "99+" : displayedUnreadCount}
                    </span>
                  )}
                </Link>
                <Link
                  href="/account"
                  aria-current={
                    pathname.startsWith("/account") ? "page" : undefined
                  }
                  onClick={closeMenu}
                >
                  My account
                </Link>
                {user.role === "ADMIN" && (
                  <Link
                    href="/admin"
                    aria-current={
                      pathname.startsWith("/admin") ? "page" : undefined
                    }
                    onClick={closeMenu}
                  >
                    Administration
                  </Link>
                )}
                {["AIRLINE_MODERATOR", "HOTEL_MODERATOR"].includes(
                  user.role,
                ) && (
                  <Link href="/dashboard" onClick={closeMenu}>
                    {user.role === "AIRLINE_MODERATOR"
                      ? "Airline workspace"
                      : "Hotel workspace"}
                  </Link>
                )}
                <button
                  className="nav-button"
                  disabled={busy}
                  onClick={signOut}
                >
                  {busy ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  aria-current={pathname === "/login" ? "page" : undefined}
                  onClick={closeMenu}
                >
                  Sign in
                </Link>
                <Link
                  className="button button-small join-button"
                  href="/register"
                  onClick={closeMenu}
                >
                  Join Triplify
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
      <Notice error>{error}</Notice>
    </header>
  );
}
