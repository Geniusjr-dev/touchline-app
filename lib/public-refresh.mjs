// Reconcile missed Realtime messages after reconnecting or returning to a tab.
// Periodic refreshes are a fallback, not a replacement for live subscriptions.
export function watchPublicRefresh(refresh, { interval = 45000, win = window, doc = document } = {}) {
  const whenVisible = () => {
    if (doc.visibilityState === "visible" && win.navigator?.onLine !== false) refresh();
  };
  const timer = win.setInterval(whenVisible, interval);
  doc.addEventListener("visibilitychange", whenVisible);
  win.addEventListener("online", whenVisible);
  win.addEventListener("pageshow", whenVisible);
  return () => {
    win.clearInterval(timer);
    doc.removeEventListener("visibilitychange", whenVisible);
    win.removeEventListener("online", whenVisible);
    win.removeEventListener("pageshow", whenVisible);
  };
}
