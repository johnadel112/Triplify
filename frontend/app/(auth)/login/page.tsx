"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { FormField } from "@/components/form-field";
import { AuthScene } from "@/components/auth-scene";
import { useAuth } from "@/components/auth-provider";
import { ApiError } from "@/lib/api";
import { safeReturnPath } from "@/lib/redirects";
import {
  loginSchema,
  validationErrors,
  type FieldErrors,
} from "@/lib/validation";

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState(
    search.get("registered")
      ? "Account created. Sign in to continue."
      : search.get("passwordChanged") || search.get("passwordReset")
        ? "Password updated. Sign in with your new password."
        : search.get("deactivated")
          ? "Your account has been deactivated."
          : "",
  );
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setErrors({});
    setNotice("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = loginSchema.safeParse(data);
    if (!parsed.success) return setErrors(validationErrors(parsed.error));
    setSubmitting(true);
    try {
      const user = await login(parsed.data);
      router.replace(
        user.mustChangePassword
          ? "/account/security"
          : safeReturnPath(search.get("next")),
      );
    } catch (error) {
      setErrors({
        ...(error instanceof ApiError ? error.fields : {}),
        form:
          error instanceof ApiError
            ? error.message
            : "Unable to sign in. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScene
      photo="/images/lake-como.jpg"
      location="Lake Como, Italy"
      eyebrow="WELCOME BACK"
      title={
        <>
          The world <em>missed you.</em>
        </>
      }
      intro="Wherever you’re headed next, we’re glad you’re here. Your plans are right where you left them."
      note="Your account, securely connected."
    >
      <form className="auth-form" onSubmit={submit} noValidate>
        <div className="auth-form-heading">
          <span className="section-kicker">MY TRIPLIFY</span>
          <h1>Welcome back.</h1>
          <p>Sign in to your personal travel space.</p>
        </div>
        {notice && <p className="form-notice success-notice">{notice}</p>}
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
        <FormField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Your password"
          error={errors.password}
          required
        />
        <p className="form-aside">
          <Link className="text-link" href="/forgot-password">
            Forgot password?
          </Link>
        </p>
        <button
          className="button button-wide"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Signing in…" : "Sign in"}{" "}
        </button>
        <p className="form-foot">
          New here? <Link href="/register">Create your account</Link>
        </p>
      </form>
    </AuthScene>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="auth-page" />}>
      <LoginForm />
    </Suspense>
  );
}
