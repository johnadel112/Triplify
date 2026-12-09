"use client";

import { Fragment, use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { clearFragment, tokenFromFragment } from "@/lib/email-auth";

/**
 * Hands the `#token=…` of an emailed link to `children`. The fragment exists
 * only in the browser, so this subtree renders there (wrap it in Suspense);
 * the token is read and then removed from the address bar and history. A link
 * opened in a tab already on this page arrives as a hash change, and starts
 * the children afresh with the new token.
 */
export function FragmentToken({
  children,
}: {
  children(token: string | null): React.ReactNode;
}) {
  use(browser("Emailed tokens are in the URL fragment, which only the browser can read."));
  const [token, setToken] = useState(() => tokenFromFragment(window.location.hash));
  useEffect(() => {
    clearFragment();
    const onHashChange = () => {
      const next = tokenFromFragment(window.location.hash);
      if (!next) return;
      setToken(next);
      clearFragment();
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return <Fragment key={token ?? "none"}>{children(token)}</Fragment>;
}
