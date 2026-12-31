/** A numeric label must round-trip exactly. "01" and "1" are distinct cards. */
export function isNumericCard(value: string | null): value is string {
  if (value === null) return false;
  const n = Number(value);
  return Number.isFinite(n) && String(n) === value;
}
