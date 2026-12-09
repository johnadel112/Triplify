/** ACC-02 / ACC-07: email verification, password recovery and email preferences. */
import { apiRequest, jsonBody } from "./api";

export type GenericResult = { success: true; message?: string };

/** Emailed tokens: 32 random bytes, base64url without padding (43 characters). */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Reads `token` from a URL fragment such as `#token=abc`. The fragment never
 * reaches a server or proxy log, so the token stays in the browser until it is
 * posted in a request body. Returns null for a missing or malformed token.
 */
export function tokenFromFragment(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return value && TOKEN.test(value) ? value : null;
}

/** Removes the fragment from the address bar so the token is not kept in history. */
export function clearFragment() {
  if (typeof window === "undefined" || !window.location.hash) return;
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search,
  );
}

export const emailAuthApi = {
  requestVerification: (email: string) =>
    apiRequest<GenericResult>("/auth/request-verification", {
      method: "POST",
      ...jsonBody({ email }),
    }),
  verifyEmail: (token: string) =>
    apiRequest<{ success: true }>("/auth/verify-email", {
      method: "POST",
      ...jsonBody({ token }),
    }),
  forgotPassword: (email: string) =>
    apiRequest<GenericResult>("/auth/forgot-password", {
      method: "POST",
      ...jsonBody({ email }),
    }),
  resetPassword: (token: string, newPassword: string) =>
    apiRequest<{ success: true; reauthenticate: true }>("/auth/reset-password", {
      method: "POST",
      ...jsonBody({ token, newPassword }),
    }),
  setEmailNotifications: (enabled: boolean) =>
    apiRequest<{ success: true; enabled: boolean }>("/auth/email-notifications", {
      method: "PATCH",
      ...jsonBody({ enabled }),
    }),
};
