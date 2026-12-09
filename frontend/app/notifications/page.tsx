"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ProtectedRoute } from "@/components/protected-route";
import {
  Breadcrumbs,
  EmptyState,
  Notice,
  Pagination,
  Skeleton,
  Toast,
} from "@/components/ui";
import {
  formatDateTime,
  notificationCategoryLabel,
  notificationHref,
  notificationsApi,
  type AppNotification,
} from "@/lib/bookings";
import { ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

function NotificationCenterContent() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      notificationsApi.list(page, 10, controller.signal),
      notificationsApi.unreadCount(controller.signal),
    ])
      .then(([listRes, countRes]) => {
        if (controller.signal.aborted) return;
        setItems(listRes.items);
        setTotal(listRes.total);
        setPageCount(Math.max(1, listRes.pageCount || 1));
        setUnreadCount(countRes.count);
        setError("");
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof ApiError
              ? cause.message
              : "Unable to load notifications.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, revision]);

  function reloadNotifications() {
    setLoading(true);
    setRevision((v) => v + 1);
  }

  async function handleMarkRead(id: string) {
    if (busyId || markingAll) return;
    setBusyId(id);
    setError("");
    try {
      await notificationsApi.markAsRead(id);
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, read: true, readAt: new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to mark notification as read.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setError("");
    try {
      const res = await notificationsApi.markAllAsRead();
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => (item.read ? item : { ...item, read: true, readAt: now })),
      );
      setUnreadCount(0);
      setToast(
        res.modifiedCount > 0
          ? `Marked ${res.modifiedCount} notification(s) as read.`
          : "All notifications are already read.",
      );
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Unable to mark all notifications as read.",
      );
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="container page-space">
      <Breadcrumbs
        items={[
          { label: "Triplify", href: "/" },
          { label: "Notifications" },
        ]}
      />

      <div className="page-header-row">
        <div>
          <span className="section-kicker">IN-APP UPDATES</span>
          <h1>Notification center</h1>
          <p className="lede">
            Booking confirmations, cancellations, refund updates, schedule
            changes, and account notices ({total} total, {unreadCount} unread).
          </p>
        </div>
        <div className="actions">
          <button
            type="button"
            disabled={loading}
            onClick={() => reloadNotifications()}
          >
            Refresh
          </button>
          <button
            type="button"
            className="button button-small"
            disabled={markingAll || unreadCount === 0}
            onClick={() => void handleMarkAllRead()}
          >
            {markingAll ? "Marking…" : "Mark all as read"}
          </button>
        </div>
      </div>

      <Toast message={toast} onDismiss={() => setToast("")} />
      <Notice error>{error}</Notice>

      {loading ? (
        <Skeleton />
      ) : items.length === 0 ? (
        <EmptyState>
          You have no notifications yet. Booking, refund, and account updates
          will appear here.
        </EmptyState>
      ) : (
        <>
          <div className="stack-list">
            {items.map((item) => {
              const target = notificationHref(item);
              return (
                <article
                  key={item.id}
                  className={
                    item.read
                      ? "card-panel notif-card"
                      : "card-panel notif-card notif-card--unread"
                  }
                >
                  <div className="booking-card__top">
                    <div className="booking-card__badges">
                      <span className="badge">
                        {notificationCategoryLabel(item.type)}
                      </span>
                      {!item.read ? (
                        <span className="status-pill status-pill--warning">
                          Unread
                        </span>
                      ) : (
                        <span className="status-pill status-pill--muted">
                          Read
                        </span>
                      )}
                    </div>
                    <small className="muted-copy">
                      {formatDateTime(item.createdAt)}
                    </small>
                  </div>

                  <h2>{item.title}</h2>
                  <p>{item.message}</p>

                  <div className="actions">
                    {target && (
                      <Link href={target.href} className="button button-small">
                        {target.label}
                      </Link>
                    )}
                    {!item.read && (
                      <button
                        type="button"
                        disabled={busyId === item.id || markingAll}
                        onClick={() => void handleMarkRead(item.id)}
                      >
                        {busyId === item.id ? "Marking…" : "Mark as read"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {pageCount > 1 && (
            <Pagination
              page={page}
              pageCount={pageCount}
              onChange={setPage}
              disabled={loading}
            />
          )}
        </>
      )}
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <div className="dusk-theme">
      <ProtectedRoute>
        <NotificationCenterContent />
      </ProtectedRoute>
    </div>
  );
}
