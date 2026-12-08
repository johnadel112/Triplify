/** Small presentational pieces shared by the hotel pages. */

export function HotelStars({ count }: { count: number }) {
  return (
    <span className="hotel-stars" aria-label={`${count}-star hotel`}>
      {"★".repeat(Math.max(0, Math.min(5, count)))}
    </span>
  );
}

export function RatingSummary({ average, count }: { average: number | null; count: number }) {
  if (!count || average === null) return <p className="field-hint">No ratings yet</p>;
  return (
    <p className="hotel-rating">
      <strong>{average.toFixed(1)}</strong> / 5 · {count} rating{count === 1 ? "" : "s"}
    </p>
  );
}

export function describeHotelTiers(tiers: { daysBefore: number; refundPercentage: number }[]) {
  const sorted = [...tiers].sort((a, b) => b.daysBefore - a.daysBefore);
  return sorted.map((tier, i) => {
    if (tier.daysBefore > 0)
      return `Cancel ${tier.daysBefore} day${tier.daysBefore === 1 ? "" : "s"} or more before check-in: ${tier.refundPercentage}% refund`;
    const smallest = sorted[sorted.length - 2]?.daysBefore ?? sorted[i - 1]?.daysBefore;
    return smallest
      ? `Cancel less than ${smallest} day${smallest === 1 ? "" : "s"} before check-in: ${tier.refundPercentage}% refund`
      : `Cancel any time before check-in: ${tier.refundPercentage}% refund`;
  });
}
