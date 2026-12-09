"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { emailAuthApi } from "@/lib/email-auth";
import { emailOnlySchema } from "@/lib/validation";
import { FormField } from "./form-field";
import { Notice } from "./ui";

/**
 * ACC-02: send a fresh verification link. With `email` (a signed-in account)
 * it is a single button; without, it asks for the address. The server allows
 * one request per minute per account and answers generically.
 */
export function ResendVerification({ email }: { email?: string }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(address: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await emailAuthApi.requestVerification(address);
      setMessage(
        `${result.message ?? "If the account is eligible, an email will be sent."} The link is valid for 24 hours.`,
      );
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.status === 429
            ? "Please wait a minute before requesting another email."
            : cause.message
          : "Unable to send the verification email. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (email)
    return (
      <div className="resend-verification">
        <button
          type="button"
          className="button button-small"
          disabled={busy}
          onClick={() => void send(email)}
        >
          {busy ? "Sending…" : "Resend verification email"}
        </button>
        <Notice>{message}</Notice>
        <Notice error>{error}</Notice>
      </div>
    );

  return (
    <form
      className="resend-verification"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = emailOnlySchema.safeParse(
          Object.fromEntries(new FormData(event.currentTarget)),
        );
        if (!parsed.success) return setError("Enter a valid email address.");
        void send(parsed.data.email);
      }}
    >
      <FormField
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        required
      />
      <button type="submit" className="button" disabled={busy}>
        {busy ? "Sending…" : "Send a new verification link"}
      </button>
      <Notice>{message}</Notice>
      <Notice error>{error}</Notice>
    </form>
  );
}
