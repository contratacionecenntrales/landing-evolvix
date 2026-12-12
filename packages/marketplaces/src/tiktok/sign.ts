import { createHmac } from "node:crypto";

/**
 * TikTok Shop Partner API request signature (HMAC-SHA256, hex):
 *   1. take every query parameter except `sign` and `access_token`, sorted by key;
 *   2. concatenate them as key + value;
 *   3. prepend the request path;
 *   4. append the raw body unless the request is multipart/form-data;
 *   5. wrap the string with the app secret on both sides;
 *   6. HMAC-SHA256 with the app secret as key.
 */
export function tiktokStringToSign(path: string, params: Record<string, string>, body: string | undefined, appSecret: string): string {
  const keys = Object.keys(params).filter((k) => k !== "sign" && k !== "access_token").sort();
  const base = path + keys.map((k) => `${k}${params[k]}`).join("") + (body ?? "");
  return `${appSecret}${base}${appSecret}`;
}

export function signTikTok(path: string, params: Record<string, string>, body: string | undefined, appSecret: string): string {
  return createHmac("sha256", appSecret).update(tiktokStringToSign(path, params, body, appSecret)).digest("hex");
}
