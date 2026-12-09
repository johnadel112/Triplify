"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { ApiError } from "@/lib/api";
import { favouritesApi, findFavourite, type Favourite, type FavouriteType } from "@/lib/favourites";

/**
 * Heart toggle for public pages. Travelers (USER role) can save; signed-out
 * visitors get a sign-in link; other roles see nothing.
 */
export function FavouriteButton({ type, targetId, title }: { type: FavouriteType; targetId: string; title: string }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const traveler = user?.role === "USER";
  const [state, setState] = useState<{ key: string; favourite: Favourite | null; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = `${type}:${targetId}`;

  useEffect(() => {
    if (!traveler) return;
    const controller = new AbortController();
    findFavourite(type, targetId, undefined, controller.signal)
      .then((favourite) => setState({ key, favourite, error: "" }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({ key, favourite: null, error: err instanceof ApiError ? err.message : "Favourites unavailable." });
      });
    return () => controller.abort();
  }, [traveler, type, targetId, key]);

  if (loading) return null;
  if (!user)
    return (
      <Link className="favourite-button" href={`/login?next=${encodeURIComponent(pathname)}`}>
        <Heart filled={false} /> <span>Sign in to save</span>
      </Link>
    );
  if (!traveler) return null;

  const current = state?.key === key ? state : null;
  const saved = Boolean(current?.favourite);

  async function toggle() {
    if (busy || !current) return;
    setBusy(true);
    try {
      if (current.favourite) {
        // A just-added favourite may not have its id yet; look it up first.
        const existing = current.favourite.id ? current.favourite : await findFavourite(type, targetId);
        if (existing) await favouritesApi.remove(existing.id);
        setState({ key, favourite: null, error: "" });
      } else {
        await favouritesApi.add(type, targetId);
        // POST does not return the favourite's id; the newest favourite is on page 1.
        const added = await findFavourite(type, targetId, undefined, undefined, 1);
        setState({ key, favourite: added ?? { id: "", type, target: { id: targetId, title } }, error: "" });
      }
    } catch (err) {
      setState({ key, favourite: current.favourite, error: err instanceof ApiError ? err.message : "Could not update favourites." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="favourite-wrap">
      <button
        type="button"
        className={`favourite-button${saved ? " is-saved" : ""}`}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${title} from favourites` : `Save ${title} to favourites`}
        disabled={busy || !current}
        onClick={() => void toggle()}
      >
        <Heart filled={saved} /> <span>{!current ? "Favourites…" : saved ? "Saved" : "Save"}</span>
      </button>
      {current?.error && (
        <span className="field-error" role="alert">
          {current.error}
        </span>
      )}
    </span>
  );
}

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.6 3.7 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.5 0 5.8 3.6 4.5 7.1-1.8 4.8-9.3 9.4-9.3 9.4z" />
    </svg>
  );
}
