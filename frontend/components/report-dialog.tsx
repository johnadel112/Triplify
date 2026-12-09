"use client";
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { checkReportReason, reportContent, REPORT_LABELS, type ReportTarget } from "@/lib/reports";
import { useAuth } from "@/components/auth-provider";
import { Dialog, Notice } from "@/components/ui";

/** The community report dialog (BLG-15, HTL reviews, public itineraries). */
export function ReportDialog({
  type,
  id,
  onClose,
}: {
  type: ReportTarget;
  id: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current || notice) return;
    const checked = checkReportReason(reason);
    if ("error" in checked) {
      setError(checked.error);
      return;
    }
    const value = checked.value;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await reportContent(type, id, value);
      setNotice(
        "Report submitted. Thank you for helping keep our community safe.",
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 409)
        setNotice("You have already reported this item.");
      else
        setError(
          e instanceof ApiError
            ? e.message
            : "Could not submit your report. Try again.",
        );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <Dialog
      title={`Report ${REPORT_LABELS[type]}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {notice ? (
        <>
          <Notice>{notice}</Notice>
          <button onClick={onClose}>Done</button>
        </>
      ) : (
        <form className="blog-stack" onSubmit={submit} noValidate>
          <label className="field">
            Reason
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              disabled={busy}
              aria-invalid={!!error}
            />
          </label>
          <Notice error>{error}</Notice>
          <button className="button" disabled={busy}>
            {busy ? "Submitting…" : "Submit report"}
          </button>
        </form>
      )}
    </Dialog>
  );
}

/** True for a signed-in, active traveler: the only accounts that may report content. */
export function useCanReport() {
  const { user, sessionError } = useAuth();
  return (
    !!user &&
    user.role === "USER" &&
    user.status === "ACTIVE" &&
    !user.mustChangePassword &&
    !sessionError
  );
}

/** A "Report …" button that opens the dialog. Hidden for guests, staff and the content's author. */
export function ReportButton({
  type,
  id,
  authorId,
  className,
}: {
  type: ReportTarget;
  id: string;
  authorId?: string;
  className?: string;
}) {
  const { user } = useAuth();
  const canReport = useCanReport();
  const [open, setOpen] = useState(false);
  if (!canReport || (authorId && user?.id === authorId)) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Report {REPORT_LABELS[type]}
      </button>
      {open && <ReportDialog type={type} id={id} onClose={() => setOpen(false)} />}
    </>
  );
}
