import {
  budgetParts,
  cityLabel,
  formatMoney,
  formatShare,
  transportLabel,
} from "@/lib/budget-summary";
import type { BudgetSummaryResponse } from "@/lib/itineraries";

const DAY_COLUMNS = [
  { key: "accommodation", label: "Accommodation" },
  { key: "food", label: "Food" },
  { key: "activities", label: "Activities" },
  { key: "inCityTransport", label: "Getting around" },
] as const;

function rateDate(value?: string) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? value
    : d
        .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
        .replace(/ /g, " "); // keep "8 Dec 2026" on one line
}

/**
 * ITN-18/19: an itinerary's budget converted to one currency: the total, what
 * it is spent on, each day, and each journey between cities.
 */
export function BudgetSummary({ summary }: { summary: BudgetSummaryResponse }) {
  const currency = summary.targetCurrency;
  const money = (amount: number) => formatMoney(amount, currency);
  const parts = budgetParts(summary);
  const largest = Math.max(...parts.map((p) => p.amount), 0);
  const rates = summary.exchangeRates;
  const ratesOn = rateDate(rates?.date ?? rates?.fetchedAt);
  const empty = summary.overallTotal <= 0;

  return (
    <div className="budget-summary">
      <div className="budget-summary-head">
        <div className="budget-summary-total">
          <span>Trip total</span>
          <strong>{money(summary.overallTotal)}</strong>
          <small>
            {summary.days.length} {summary.days.length === 1 ? "day" : "days"} ·{" "}
            {summary.transportCosts.length}{" "}
            {summary.transportCosts.length === 1 ? "journey" : "journeys"} between cities
          </small>
        </div>
        <p className="budget-summary-rates">
          {rates
            ? `Converted to ${currency} with ${rates.provider} rates${ratesOn ? ` of ${ratesOn}` : ""}.`
            : `All amounts are already in ${currency}; no conversion needed.`}
          {rates?.stale && (
            <span className="budget-summary-stale" role="status">
              <span aria-hidden="true">⚠</span> Rates could not be refreshed; these are the last ones fetched.
            </span>
          )}
        </p>
      </div>

      {empty ? (
        <p className="budget-summary-empty">
          Nothing to add up yet. Add days with budgets or activity costs, or a journey between cities, and the
          total appears here.
        </p>
      ) : (
        <>
          <section aria-labelledby="budget-breakdown-heading">
            <h3 id="budget-breakdown-heading">Where the money goes</h3>
            <ul className="budget-bars">
              {parts.map((p) => (
                <li key={p.key} title={`${p.label}: ${money(p.amount)} (${formatShare(p.share)} of the total)`}>
                  <span className="budget-bars-label">{p.label}</span>
                  <span className="budget-bars-track" aria-hidden="true">
                    {p.amount > 0 && (
                      <span className="budget-bars-fill" style={{ width: `${Math.max(1, (p.amount / largest) * 100)}%` }} />
                    )}
                  </span>
                  <span className="budget-bars-value">
                    {money(p.amount)} <small>{formatShare(p.share)}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {summary.days.length > 0 && (
            <section aria-labelledby="budget-days-heading">
              <h3 id="budget-days-heading">By day</h3>
              <div className="budget-table-wrap">
                <table className="budget-table">
                  <thead>
                    <tr>
                      <th scope="col">Day</th>
                      {DAY_COLUMNS.map((c) => (
                        <th scope="col" key={c.key}>
                          {c.label}
                        </th>
                      ))}
                      <th scope="col">Day total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.days.map((d) => (
                      <tr key={d.dayId}>
                        <th scope="row">
                          Day {d.dayNumber} · {cityLabel(d.cityName || d.cityCode)}
                          {d.date && <small>{rateDate(d.date)}</small>}
                        </th>
                        {DAY_COLUMNS.map((c) => (
                          <td key={c.key} className={d.subtotals[c.key] ? undefined : "is-zero"}>
                            {d.subtotals[c.key] ? money(d.subtotals[c.key]) : "—"}
                          </td>
                        ))}
                        <td className="budget-table-total">{money(d.subtotals.dayTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {summary.transportCosts.length > 0 && (
            <section aria-labelledby="budget-transport-heading">
              <h3 id="budget-transport-heading">Between cities</h3>
              <div className="budget-table-wrap">
                <table className="budget-table">
                  <thead>
                    <tr>
                      <th scope="col">Journey</th>
                      <th scope="col">By</th>
                      <th scope="col">Paid in</th>
                      <th scope="col">In {currency}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.transportCosts.map((t) => (
                      <tr key={t.id}>
                        <th scope="row">
                          {cityLabel(t.fromCity)} → {cityLabel(t.toCity)}
                        </th>
                        <td>{transportLabel(t.transportType)}</td>
                        <td>{formatMoney(t.originalCost, t.originalCurrency)}</td>
                        <td className="budget-table-total">{money(t.convertedCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
