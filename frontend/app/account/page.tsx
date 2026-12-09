"use client";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { ResendVerification } from "@/components/resend-verification";
export default function AccountPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <>
      <span className="section-kicker">WELCOME BACK</span>
      <h2>{user.name}</h2>
      <p>Your personal details and security, in one place.</p>
      <dl className="profile-summary">
        <dt>Email</dt>
        <dd>
          {user.email}{" "}
          <span
            className={`badge ${user.emailVerified ? "badge-success" : "badge-warning"}`}
          >
            {user.emailVerified ? "Verified" : "Not verified"}
          </span>
        </dd>
        <dt>Preferred currency</dt>
        <dd>{user.preferredCurrency}</dd>
        <dt>Account status</dt>
        <dd>{user.status}</dd>
      </dl>
      {!user.emailVerified && (
        <section className="verify-callout" aria-labelledby="verify-heading">
          <h3 id="verify-heading">Verify your email address</h3>
          <p>
            Bookings work without it, but Triplify only sends booking and
            account emails to verified addresses. Use the link we emailed you,
            or request a new one.
          </p>
          <ResendVerification email={user.email} />
        </section>
      )}
      <div className="actions">
        <Link className="button" href="/account/profile">
          Edit profile
        </Link>
        <Link className="text-link" href="/account/security">
          Security settings
        </Link>
      </div>
    </>
  );
}
