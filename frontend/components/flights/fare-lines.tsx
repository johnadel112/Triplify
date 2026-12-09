import { formatMoney } from "@/lib/bookings";

const LABEL = { adult: "Adult", child: "Child", infant: "Infant" } as const;

/** FLT-12(b): "2 × Adult at $250.00 = $500.00" rows for one flight. */
export function FareLines({
  lines,
  currency,
  caption,
}: {
  lines: { type: "adult" | "child" | "infant"; count: number; fare: number; total: number }[];
  currency?: string;
  caption?: string;
}) {
  return (
    <div className="fare-lines">
      {caption && <span className="fare-lines-caption">{caption}</span>}
      <ul>
        {lines.map((line) => (
          <li key={line.type}>
            <span>
              {line.count} × {LABEL[line.type]}
              {line.count === 1 ? "" : "s"} at {formatMoney(line.fare, currency)}
              {line.type === "infant" ? " (10% of the fare, on a lap)" : ""}
            </span>
            <strong>{formatMoney(line.total, currency)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
