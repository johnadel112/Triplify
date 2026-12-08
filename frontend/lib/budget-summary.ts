import type { BudgetSummaryResponse } from "./itineraries";

/** Display order and labels of the parts of a trip budget. */
export const BUDGET_PARTS = [
  { key: "accommodation", label: "Accommodation" },
  { key: "food", label: "Food" },
  { key: "activities", label: "Activities" },
  { key: "inCityTransport", label: "Getting around" },
  { key: "intercity", label: "Between cities" },
] as const;

export type BudgetPartKey = (typeof BUDGET_PARTS)[number]["key"];

export interface BudgetPart {
  key: BudgetPartKey;
  label: string;
  amount: number;
  /** Share of the overall total, 0–1 (0 when the total is 0). */
  share: number;
}

/** Each part of the budget with its share of the total, largest first; intercity transport counts as a part. */
export function budgetParts(summary: BudgetSummaryResponse): BudgetPart[] {
  const amounts: Record<BudgetPartKey, number> = {
    ...summary.categorySubtotals,
    intercity: summary.intercityTransportTotal,
  };
  const total = summary.overallTotal;
  return BUDGET_PARTS.map(({ key, label }) => ({
    key,
    label,
    amount: amounts[key] ?? 0,
    share: total > 0 ? (amounts[key] ?? 0) / total : 0,
  })).sort((a, b) => b.amount - a.amount);
}

/** "£1,234.50"; unknown currency codes fall back to "1,234.50 XYZ" rather than throwing. */
export function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** "12%", or "<1%" for a sliver that would otherwise read as nothing. */
export function formatShare(share: number) {
  if (share <= 0) return "0%";
  if (share < 0.01) return "<1%";
  return `${Math.round(share * 100)}%`;
}

/** City codes are stored lower-case ("new_york"); show them as names. */
export function cityLabel(code: string) {
  return code
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** "FLIGHT" → "Flight". */
export const transportLabel = (type: string) => type.charAt(0) + type.slice(1).toLowerCase();
