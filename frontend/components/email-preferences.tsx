"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError } from "@/lib/api";
import { emailAuthApi } from "@/lib/email-auth";
import { useAuth } from "./auth-provider";
import { Checkbox, Notice } from "./ui";

/** Opt in or out of optional notification emails (PATCH /auth/email-notifications). */
export function EmailPreferences() {
  const { user, reload } = useAuth();
  const [enabled, setEnabled] = useState(user?.emailNotifications ?? true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  if (!user) return null;

  async function change(next: boolean) {
    if (busy) return;
    const previous = enabled;
    setEnabled(next);
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await emailAuthApi.setEmailNotifications(next);
      setEnabled(result.enabled);
      setMessage(
        result.enabled
          ? "Notification emails are on."
          : "Notification emails are off. You will still see notifications in Triplify.",
      );
      await reload().catch(() => null);
    } catch (cause) {
      setEnabled(previous);
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to save your email preference.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-block" aria-labelledby="email-pref-heading">
      <h3 id="email-pref-heading">Email notifications</h3>
      <p>
        Booking confirmations, cancellations, refunds and flight changes are
        always in your notification centre. Choose whether Triplify also emails
        them to you.
      </p>
      <Checkbox
        label="Email me about my bookings and account"
        checked={enabled}
        disabled={busy}
        onChange={(event) => void change(event.target.checked)}
      />
      {!user.emailVerified && (
        <p className="field-hint">
          Emails are only sent to verified addresses.{" "}
          <Link className="text-link" href="/account">
            Verify your email
          </Link>{" "}
          to receive them.
        </p>
      )}
      <Notice>{message}</Notice>
      <Notice error>{error}</Notice>
    </section>
  );
}
