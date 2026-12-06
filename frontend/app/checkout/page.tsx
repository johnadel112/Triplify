"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ProtectedRoute } from "@/components/protected-route";
import { CheckoutFlow } from "@/components/checkout-flow";
import { Breadcrumbs, EmptyState, Skeleton } from "@/components/ui";
import type { BookingType } from "@/lib/bookings";

export const dynamic = "force-dynamic";

function CheckoutContent() {
  const params = useSearchParams();
  const rawType = (params.get("type") ?? "").toUpperCase();
  const bookingId = params.get("bookingId")?.trim() ?? "";
  const paymentId = params.get("paymentId")?.trim() || undefined;
  const redirectStatus = params.get("redirect_status")?.trim() || undefined;

  const validType: BookingType | null =
    rawType === "FLIGHT" || rawType === "HOTEL" ? rawType : null;

  if (!validType || !bookingId) {
    return (
      <div className="container page-space">
        <Breadcrumbs
          items={[
            { label: "Triplify", href: "/" },
            { label: "My bookings", href: "/bookings" },
            { label: "Checkout" },
          ]}
        />
        <span className="section-kicker">SHARED CHECKOUT</span>
        <h1>Select a booking to pay</h1>
        <EmptyState>
          Open checkout from a held flight or hotel reservation in My Bookings
          (for example, <code>/checkout?type=HOTEL&amp;bookingId=…</code> or{" "}
          <code>/checkout?type=FLIGHT&amp;bookingId=…</code>).
        </EmptyState>
        <div className="actions" style={{ marginTop: "20px" }}>
          <Link href="/bookings" className="button">
            Go to My bookings
          </Link>
          <Link href="/" className="text-link">
            Return home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <CheckoutFlow
      bookingType={validType}
      bookingId={bookingId}
      initialPaymentId={paymentId}
      redirectStatus={redirectStatus}
    />
  );
}

export default function CheckoutPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="container page-space">
            <Skeleton />
          </div>
        }
      >
        <CheckoutContent />
      </Suspense>
    </ProtectedRoute>
  );
}
