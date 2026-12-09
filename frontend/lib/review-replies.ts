/** HTL-26: hotel moderators answer reviews of their assigned hotel. */
import { apiRequest, jsonBody } from "./api";

export const REPLY_MAX = 2000;

export interface ModeratorReply {
  text: string;
  updatedAt: string;
}

/** Why a reply cannot be sent yet, or "" when the server will accept it. */
export function replyProblem(text: string): string {
  if (!text.trim()) return "Write a reply before saving.";
  if (text.length > REPLY_MAX) return `Keep replies to ${REPLY_MAX} characters (now ${text.length}).`;
  return "";
}

/** Average rating with one decimal, or a dash when no review has a rating yet. */
export function formatAverage(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(1) : "–";
}

export const reviewRepliesApi = {
  save: (reviewId: string, text: string) =>
    apiRequest<{ success: boolean; reply: ModeratorReply | null }>(
      `/reviews/${encodeURIComponent(reviewId)}/reply`,
      { method: "PUT", ...jsonBody({ text: text.trim() }) },
    ),
  remove: (reviewId: string) =>
    apiRequest<{ success: boolean; reply: null }>(
      `/reviews/${encodeURIComponent(reviewId)}/reply`,
      { method: "DELETE" },
    ),
};
