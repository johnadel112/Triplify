/** Great-circle maths on a sphere (degrees in, degrees out). */

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function normalizeBearing(b: number) {
  return ((b % 360) + 360) % 360;
}

/** Signed difference a - b in (-180, 180]. */
export function angleDiff(a: number, b: number) {
  const d = normalizeBearing(a - b);
  return d > 180 ? d - 360 : d;
}

/** Initial bearing from point 1 to point 2, clockwise from true north. */
export function bearing(lat1: number, lng1: number, lat2: number, lng2: number) {
  const φ1 = rad(lat1);
  const φ2 = rad(lat2);
  const Δλ = rad(lng2 - lng1);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return normalizeBearing(deg(Math.atan2(y, x)));
}

/** Point a fraction f (0..1) of the way along the great circle between two points. */
export function interpolate(lat1: number, lng1: number, lat2: number, lng2: number, f: number) {
  const φ1 = rad(lat1);
  const λ1 = rad(lng1);
  const φ2 = rad(lat2);
  const λ2 = rad(lng2);
  const δ =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2,
      ),
    );
  if (δ === 0) return { lat: lat1, lng: lng1 };
  const a = Math.sin((1 - f) * δ) / Math.sin(δ);
  const b = Math.sin(f * δ) / Math.sin(δ);
  const x = a * Math.cos(φ1) * Math.cos(λ1) + b * Math.cos(φ2) * Math.cos(λ2);
  const y = a * Math.cos(φ1) * Math.sin(λ1) + b * Math.cos(φ2) * Math.sin(λ2);
  const z = a * Math.sin(φ1) + b * Math.sin(φ2);
  return { lat: deg(Math.atan2(z, Math.sqrt(x * x + y * y))), lng: deg(Math.atan2(y, x)) };
}
