// Clock values are elapsed match-clock minutes, not time of day.
export function periodBounds(duration, extra, period) {
  const ends = [0, duration * 30, duration * 60, duration * 60 + extra * 30, (duration + extra) * 60];
  if (!Number.isInteger(period) || period < 1 || period > 4) return null;
  return { start: ends[period - 1], end: ends[period] };
}
export function joinClock(duration, extra, period, minutes, seconds, halfTime = false) {
  const bounds = periodBounds(duration, extra, period);
  const text = String(minutes).trim();
  const value = /^(\d{1,3})(?:\+(\d{1,2}))?$/.exec(text);
  if (!bounds || !value || !/^\d{1,2}$/.test(String(seconds))) return null;
  const base = Number(value[1]);
  const added = Number(value[2] || 0);
  if (Number(seconds) > 59 || (value[2] && (base * 60 !== bounds.end || added > 45))) return null;
  const elapsed = (base + added) * 60 + Number(seconds);
  if (elapsed < (halfTime ? bounds.end : bounds.start) || elapsed > bounds.end + 2700) return null;
  return elapsed;
}
export function earlierEventTime(duration, period, minute) {
  const bounds = periodBounds(duration, 0, period);
  const value = /^(\d{1,3})(?:\+(\d{1,2}))?$/.exec(String(minute).trim());
  if (![1, 2].includes(period) || !bounds || !value) return null;
  const base = Number(value[1]);
  const added = Number(value[2] || 0);
  if (value[2] && (base * 60 !== bounds.end || added < 1 || added > 45)) return null;
  if (!value[2] && base * 60 > bounds.end) return null;
  const displayMinute = base + added;
  const elapsedSeconds = (displayMinute - 1) * 60 + 1;
  if (elapsedSeconds < bounds.start || elapsedSeconds > bounds.end + 2700) return null;
  return { period, displayMinute, elapsedSeconds };
}
export function historicalEventFits(event, period, elapsed) {
  return elapsed !== null && (event.period < period || (event.period === period && event.elapsedSeconds <= elapsed));
}
export const chronologicalEvents = (events) => [...events].sort((a,b) => a.period-b.period || a.elapsedSeconds-b.elapsedSeconds);
