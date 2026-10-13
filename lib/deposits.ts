/**
 * The automatic deposit for an online booking request, in cents, or null for none.
 * No deposit when the price is unknown, under the studio's minimum, or the service's deposit % is 0 (e.g. mastering).
 */
export function depositFor({ rate, percent, minimum }: { rate: number | null; percent: number | null; minimum: number }) {
  if (!rate || !percent || rate < minimum) return null;
  return Math.round((rate * percent) / 100);
}
