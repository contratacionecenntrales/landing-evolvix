/** Spanish number formatting for Jarvis answers (deterministic, locale-independent). */
const fixed = (x: number, d: number) => {
  const s = (Math.round((x + Number.EPSILON) * 10 ** d) / 10 ** d).toFixed(d);
  const [int, dec] = s.split(".");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec ? `${grouped},${dec}` : grouped;
};
export const pct = (x: number, d = 1) => `${fixed(x * 100, d)} %`;
export const num = (x: number, d = 1) => fixed(x, d);
export const money = (x: number, currency: string) => {
  const v = fixed(Math.abs(x), 2);
  const sign = x < 0 ? "-" : "";
  return currency === "USD" ? `${sign}$${v}` : currency === "GBP" ? `${sign}£${v}` : `${sign}${v} ${currency === "EUR" ? "€" : currency}`;
};
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
