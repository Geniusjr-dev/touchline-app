self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = { title: "Touchline", body: event.data ? event.data.text() : "Match update." };
  }
  event.waitUntil(self.registration.showNotification(message.title || "Touchline", {
    body: message.body || "Match update.",
    icon: "/touchline-icon.svg",
    ...(message.image ? { image: message.image } : {}),
    badge: "/touchline-badge.svg",
    tag: message.tag || "touchline-match-update",
    renotify: message.renotify !== false,
    silent: message.renotify === false,
    data: { url: message.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target = `${self.location.origin}/`;
  try {
    const candidate = new URL(event.notification.data?.url || "/", self.location.origin);
    if (candidate.origin === self.location.origin && ["https:", "http:"].includes(candidate.protocol)) target = candidate.href;
  } catch {
    // Invalid notification links return to the home page.
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => client.url === target);
    if (existing) {
      await existing.focus();
      return;
    }
    await self.clients.openWindow(target);
  })());
});
