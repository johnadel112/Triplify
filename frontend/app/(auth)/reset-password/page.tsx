"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthScene } from "@/components/auth-scene";
import { FormField } from "@/components/form-field";
import { FragmentToken } from "@/components/fragment-token";
import { useAuth } from "@/components/auth-provider";
import { ApiError } from "@/lib/api";
import { emailAuthApi } from "@/lib/email-auth";
import {
  resetPasswordSchema,
  validationErrors,
  type FieldErrors,
} from "@/lib/validation";

function ResetForm({ token }: { token: string | null }) {
  const router = useRouter();
  const { reload } = useAuth();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  if (!token)
    return (
      <div className="auth-form">
        <div className="auth-form-heading">
          <span className="section-kicker">RESET PASSWORD</span>
          <h1>This link is not valid.</h1>
          <p>
            Open the most recent recovery email and use its link, or request a
            new one. Links expire after 30 minutes and work only once.
          </p>
        </div>
        <Link className="button button-wide" href="/forgot-password">
          Request a new link
        </Link>
      </div>
    );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !token) return;
    setErrors({});
    const parsed = resetPasswordSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) return setErrors(validationErrors(parsed.error));
    setSubmitting(true);
    try {
      await emailAuthApi.resetPassword(token, parsed.data.newPassword);
      // Every session was revoked; forget any signed-in user before signing in again.
      await reload().catch(() => null);
      router.replace("/login?passwordReset=1");
    } catch (error) {
      setErrors({
        form:
          error instanceof ApiError
            ? error.status === 400 || error.status === 404
              ? "This recovery link is invalid or has expired. Request a new one."
              : error.message
            : "Unable to reset your password. Please try again.",
      });
      setSubmitting(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <div className="auth-form-heading">
        <span className="section-kicker">RESET PASSWORD</span>
        <h1>Choose a new password.</h1>
        <p>Use 8 to 72 characters with at least one letter and one number.</p>
      </div>
      {errors.form && (
        <p className="form-notice error-notice" role="alert">
          {errors.form}{" "}
          <Link className="text-link" href="/forgot-password">
            Request a new link
          </Link>
        </p>
      )}
      <FormField
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        error={errors.newPassword}
        required
      />
      <FormField
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword}
        required
      />
      <button className="button button-wide" type="submit" disabled={submitting}>
        {submitting ? "Saving…" : "Save new password"}
      </button>
      <p className="form-foot">
        Signing in again is required on every device after a reset.
      </p>
    </form>
  );
}

/** ACC-07: set a new password from the emailed `#token=` link. */
export default function ResetPasswordPage() {
  return (
    <AuthScene
      photo="/images/patagonia.jpg"
      location="Patagonia"
      eyebrow="ACCOUNT RECOVERY"
      title={
        <>
          A fresh <em>start.</em>
        </>
      }
      intro="Choose a new password for your Triplify account."
      note="Recovery links work once and expire after 30 minutes."
    >
      <Suspense fallback={<div className="auth-form" role="status">Checking your link…</div>}>
        <FragmentToken>{(token) => <ResetForm token={token} />}</FragmentToken>
      </Suspense>
    </AuthScene>
  );
}
