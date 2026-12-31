// Opens the app when a reminder is tapped, or passes the pressed button on to it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url = self.registration.scope, tasks, profile } = event.notification.data ?? {};
  const act = event.action && Array.isArray(tasks) ? { type: 'care-act', action: event.action, tasks, profile } : null;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      if (open) { if (act) open.postMessage(act); return open.focus(); }
      return self.clients.openWindow(act ? `${url}#/today?act=${act.action}&profile=${encodeURIComponent(profile ?? '')}&tasks=${encodeURIComponent(tasks.join(','))}` : url);
    }),
  );
});
