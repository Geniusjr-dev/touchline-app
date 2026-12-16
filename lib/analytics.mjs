export const ANALYTICS_CHOICE = "touchline-analytics-choice-v1";
export const ANALYTICS_VISITOR = "touchline-analytics-visitor-v1";
export const ANALYTICS_CHANGE = "touchline-analytics-change";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_LISTS = new Set(["/", "/news", "/leagues", "/following", "/search"]);
export function analyticsPath(value) {
  if (typeof value !== "string" || value.length > 100) return null;
  if (PUBLIC_LISTS.has(value)) return value;
  const parts = value.match(/^\/(match|league|team|player|news)\/([^/]+)$/);
  return parts && UUID.test(parts[2]) ? `/${parts[1]}/${parts[2].toLowerCase()}` : null;
}
export function privacySignal(browser) {
  return browser?.globalPrivacyControl === true || browser?.doNotTrack === "1";
}
export function analyticsChoice(storage, browser) {
  if (privacySignal(browser)) return "denied";
  try {
    const choice = storage.getItem(ANALYTICS_CHOICE);
    return ["allowed", "denied"].includes(choice) ? choice : null;
  } catch { return "denied"; }
}
export function analyticsDevice(browser, width) {
  if (/ipad|tablet|android(?!.*mobile)/i.test(browser?.userAgent || "") || (browser?.platform === "MacIntel" && browser?.maxTouchPoints > 1)) return "tablet";
  if (browser?.userAgentData?.mobile || /mobile|iphone|android/i.test(browser?.userAgent || "") || width < 600) return "mobile";
  return "desktop";
}
export function validatedVisit(body) {
  const path = analyticsPath(body?.path);
  if (!path || typeof body?.visitor !== "string" || !UUID.test(body.visitor) || !["view", "heartbeat"].includes(body.kind) || !["mobile", "tablet", "desktop"].includes(body.device)) return null;
  return { path, visitor: body.visitor.toLowerCase(), kind: body.kind, device: body.device };
}
