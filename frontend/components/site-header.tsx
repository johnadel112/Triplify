"use client";
import { HomeSectionLink } from "./home-section-link";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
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
          TRIPLIFY
          <span className="brand-rule" aria-hidden="true" />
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
          <div className="nav-account">
            {!loading && user ? (
              <>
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
