"use client";

import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { clearFragment, tokenFromFragment } from "@/lib/email-auth";

/**
 * Hands the `#token=…` of an emailed link to `children`. The fragment exists
 * only in the browser, so this subtree renders there (wrap it in Suspense);
 * the token is read once and then removed from the address bar and history.
 */
export function FragmentToken({
  children,
}: {
  children(token: string | null): React.ReactNode;
}) {
  use(browser("Emailed tokens are in the URL fragment, which only the browser can read."));
  const [token] = useState(() => tokenFromFragment(window.location.hash));
  useEffect(() => clearFragment(), []);
  return children(token);
}
