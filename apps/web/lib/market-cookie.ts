/** Cookie with the market chosen in the switcher. Plain module: the server layout and the client switcher import it. */
export const MARKET_COOKIE = "evx-market";

/** Client side: remember the market for a year (the server checks it is allowed on every request). */
export function rememberMarket(key: string) {
  document.cookie = `${MARKET_COOKIE}=${encodeURIComponent(key)}; path=/; max-age=31536000; samesite=lax`;
}
