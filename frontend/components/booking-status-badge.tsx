"use client";

import { useEffect, useState } from "react";
import { formatHoldCountdown, type RefundStatus } from "@/lib/bookings";

const STATUS_CLASS: Record<string, string> = {
  CONFIRMED: "status-pill status-pill--success",
  SUCCEEDED: "status-pill status-pill--success",
  COMPLETED: "status-pill status-pill--info",
  PENDING: "status-pill status-pill--warning",
  PENDING_PAYMENT: "status-pill status-pill--warning",
  DRAFT: "status-pill",
  CANCELLED: "status-pill status-pill--danger",
  FAILED: "status-pill status-pill--danger",
  EXPIRED: "status-pill status-pill--muted",
  REFUNDED: "status-pill status-pill--info",
  PARTIALLY_REFUNDED: "status-pill status-pill--info",
  NOT_APPLICABLE: "status-pill status-pill--muted",
};

const STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: "Pending payment",
  PARTIALLY_REFUNDED: "Partially refunded",
  NOT_APPLICABLE: "No refund applicable",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  PENDING: "Pending",
  SUCCEEDED: "Succeeded",
  FAILED: "Failed",
  EXPIRED: "Expired",
  REFUNDED: "Refunded",
  DRAFT: "Draft",
};

export function StatusBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  const cls = STATUS_CLASS[status] ?? "status-pill";
  return <span className={cls}>{STATUS_LABELS[status] ?? status}</span>;
}

export function RefundStatusBadge({ status }: { status?: RefundStatus | string | null }) {
  if (!status) return null;
  const labelMap: Record<string, string> = {
    SUCCEEDED: "Refund succeeded",
    PENDING: "Refund pending",
    FAILED: "Refund failed",
    NOT_APPLICABLE: "No refund applicable",
  };
  const cls = STATUS_CLASS[status] ?? "status-pill";
  return <span className={cls}>{labelMap[status] ?? status}</span>;
}

export function HoldCountdown({
  holdExpiresAt,
  onExpire,
}: {
  holdExpiresAt?: string;
  onExpire?: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!holdExpiresAt) return;
    const id = window.setInterval(() => {
      const next = Date.now();
      setNowMs(next);
      const info = formatHoldCountdown(holdExpiresAt, next);
      if (info.expired) {
        window.clearInterval(id);
        onExpire?.();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [holdExpiresAt, onExpire]);

  if (!holdExpiresAt) return null;
  const info = formatHoldCountdown(holdExpiresAt, nowMs);

  return (
    <div
      className={info.expired ? "hold-banner hold-banner--expired" : "hold-banner"}
      role="status"
      aria-live="polite"
    >
      <span className="hold-banner__label">
        {info.expired ? "Reservation hold expired" : "Hold expires in"}
      </span>
      <strong className="hold-banner__timer">{info.label}</strong>
    </div>
  );
}
