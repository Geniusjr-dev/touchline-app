import { periodBounds } from "./join-live.mjs";

export const EVENT_TIME_TYPES = ["goal", "yellow", "red", "miss", "sub"];
export const EVENT_PERIOD_LABELS = {
  1: "First half", 2: "Second half", 3: "First half of extra time", 4: "Second half of extra time",
};

export function eventTimeCorrectionPeriods(match) {
  if (!match || !["live", "ht", "et_live", "et_ht", "ft"].includes(match.status)) return [];
  const stored = Number(match.current_period || 0);
  const last = stored >= 1 && stored <= 4 ? stored : match.status === "ft" ? 2 : 1;
  return Array.from({ length: last }, (_, index) => index + 1);
}

function boundsFor(match, period) {
  return periodBounds(Number(match.competition?.match_duration_minutes || 90), Number(match.competition?.extra_time_minutes || 30), period);
}

export function eventTimeCorrectionDraft(event, match) {
  const period = Number(event.period || 1);
  const display = Number(event.display_minute ?? event.minute ?? 1);
  const bounds = boundsFor(match, period);
  const end = bounds ? Math.ceil(bounds.end / 60) : display;
  return { period, minute: display > end ? `${end}+${display - end}` : String(display) };
}

export function parseEventTimeCorrection(match, period, value) {
  const chosen = Number(period);
  if (!eventTimeCorrectionPeriods(match).includes(chosen)) return { error: "Select a period that has been played." };
  const bounds = boundsFor(match, chosen);
  const first = Math.floor(bounds.start / 60) + 1;
  const end = Math.ceil(bounds.end / 60);
  const result = /^(\d{1,3})(?:\+(\d{1,2}))?$/.exec(String(value ?? "").trim().replace(/['′\s]/g, ""));
  if (!result) return { error: `Enter a match minute, such as ${first} or ${end}+2.` };
  const base = Number(result[1]);
  const added = Number(result[2] || 0);
  if (result[2] !== undefined && (base !== end || added < 1 || added > 45)) {
    return { error: `Enter added time as ${end}+1 to ${end}+45.` };
  }
  if (base < first || base > end) return { error: `Enter a minute from ${first} to ${end}, or use ${end}+n for added time.` };
  const displayMinute = base + added;
  const elapsedSeconds = Math.max(bounds.start + 1, (displayMinute - 1) * 60 + 1);
  if (elapsedSeconds > bounds.end + 2700) return { error: "That time is outside the selected period." };
  return { period: chosen, displayMinute, elapsedSeconds };
}
