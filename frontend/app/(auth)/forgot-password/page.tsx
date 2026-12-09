"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthScene } from "@/components/auth-scene";
import { FormField } from "@/components/form-field";
import { ApiError } from "@/lib/api";
import { emailAuthApi } from "@/lib/email-auth";
import {
  emailOnlySchema,
  validationErrors,
  type FieldErrors,
} from "@/lib/validation";

/** ACC-07: request a password recovery email. */
export default function ForgotPasswordPage() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sent, setSent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setErrors({});
    const parsed = emailOnlySchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) return setErrors(validationErrors(parsed.error));
    setSubmitting(true);
    try {
      const result = await emailAuthApi.forgotPassword(parsed.data.email);
      // The server answers the same way whether or not the account exists.
      setSent(
        result.message ?? "If the account is eligible, an email will be sent.",
      );
    } catch (error) {
      setErrors({
        form:
          error instanceof ApiError
            ? error.message
            : "Unable to send the recovery email. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScene
      photo="/images/iceland.jpg"
      location="Iceland"
      eyebrow="ACCOUNT RECOVERY"
      title={
        <>
          Back on the <em>road soon.</em>
        </>
      }
      intro="Enter the email address on your account and we will send you a link to choose a new password."
      note="Recovery links expire after 30 minutes."
    >
      <form className="auth-form" onSubmit={submit} noValidate>
        <div className="auth-form-heading">
          <span className="section-kicker">FORGOT PASSWORD</span>
          <h1>Reset your password.</h1>
          <p>We will email you a single-use recovery link.</p>
        </div>
        {sent && (
          <p className="form-notice success-notice" role="status">
            {sent} Check your inbox, and your spam folder, for a message from
            Triplify.
          </p>
        )}
        {errors.form && (
          <p className="form-notice error-notice" role="alert">
            {errors.form}
          </p>
        )}
        <FormField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={errors.email}
          required
        />
        <button
          className="button button-wide"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Sending…" : sent ? "Send another link" : "Send recovery link"}
        </button>
        <p className="form-foot">
          Remembered it? <Link href="/login">Back to sign in</Link>
        </p>
      </form>
    </AuthScene>
  );
}
