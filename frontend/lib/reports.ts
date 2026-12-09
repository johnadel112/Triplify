import { apiRequest, jsonBody } from "./api";

/** Content the backend accepts reports for (POST /reports). */
export type ReportTarget = "POST" | "COMMENT" | "REVIEW" | "ITINERARY";

export const REPORT_LABELS: Record<ReportTarget, string> = {
  POST: "post",
  COMMENT: "comment",
  REVIEW: "review",
  ITINERARY: "itinerary",
};

/** Normalised reason, or an error message when it is outside 3–1,000 characters. */
export function checkReportReason(reason: string): { value: string } | { error: string } {
  const value = reason.trim();
  if (value.length < 3 || value.length > 1000) return { error: "Provide a reason of 3–1,000 characters." };
  return { value };
}

export const reportContent = (targetType: ReportTarget, targetId: string, reason: string) =>
  apiRequest<unknown>("/reports", { method: "POST", ...jsonBody({ targetType, targetId, reason }) });
