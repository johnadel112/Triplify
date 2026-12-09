"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { AuthScene } from "@/components/auth-scene";
import { FragmentToken } from "@/components/fragment-token";
import { ResendVerification } from "@/components/resend-verification";
import { useAuth } from "@/components/auth-provider";
import { ApiError } from "@/lib/api";
import { emailAuthApi } from "@/lib/email-auth";

type State =
  | { status: "verifying" }
  | { status: "verified" }
  | { status: "failed"; message: string };

function Verify({ token }: { token: string | null }) {
  const { user, reload } = useAuth();
  const started = useRef(false);
  const [state, setState] = useState<State>(
    token
      ? { status: "verifying" }
      : { status: "failed", message: "This verification link is incomplete." },
  );

  useEffect(() => {
    // A token is single-use: never send it twice (React may re-run effects in development).
    if (!token || started.current) return;
    started.current = true;
    emailAuthApi
      .verifyEmail(token)
      .then(async () => {
        setState({ status: "verified" });
        await reload().catch(() => null);
      })
      .catch((cause) =>
        setState({
          status: "failed",
          message:
            cause instanceof ApiError && cause.status < 500
              ? "This verification link is invalid, already used or expired."
              : "We could not reach Triplify. Reload this page to try again.",
        }),
      );
  }, [token, reload]);

  if (state.status === "verifying")
    return (
      <div className="auth-form" role="status">
        <div className="auth-form-heading">
          <span className="section-kicker">EMAIL VERIFICATION</span>
          <h1>Verifying your email…</h1>
        </div>
      </div>
    );

  if (state.status === "verified")
    return (
      <div className="auth-form">
        <div className="auth-form-heading">
          <span className="section-kicker">EMAIL VERIFICATION</span>
          <h1>Email verified.</h1>
          <p role="status">
            Thank you. Triplify can now send booking and account emails to you.
          </p>
        </div>
        <Link className="button button-wide" href={user ? "/account" : "/login"}>
          {user ? "Go to my account" : "Sign in"}
        </Link>
      </div>
    );

  return (
    <div className="auth-form">
      <div className="auth-form-heading">
        <span className="section-kicker">EMAIL VERIFICATION</span>
        <h1>We could not verify this link.</h1>
        <p className="form-notice error-notice" role="alert">
          {state.message}
        </p>
        <p>
          Links are valid for 24 hours and only the newest one works. Request a
          new link below.
        </p>
      </div>
      <ResendVerification email={user?.email} />
      <p className="form-foot">
        <Link href={user ? "/account" : "/login"}>
          {user ? "Back to my account" : "Back to sign in"}
        </Link>
      </p>
    </div>
  );
}

/** ACC-02: confirm an email address from the emailed `#token=` link. */
export default function VerifyEmailPage() {
  return (
    <AuthScene
      photo="/images/kyoto.jpg"
      location="Kyoto, Japan"
      eyebrow="ALMOST THERE"
      title={
        <>
          One quick <em>check.</em>
        </>
      }
      intro="Verifying your email lets Triplify send booking confirmations and account notices."
      note="Your link is checked securely in the browser."
    >
      <Suspense fallback={<div className="auth-form" role="status">Checking your link…</div>}>
        <FragmentToken>{(token) => <Verify token={token} />}</FragmentToken>
      </Suspense>
    </AuthScene>
  );
}
