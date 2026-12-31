// Opens the app when a reminder is tapped, or passes the pressed button on to it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url = self.registration.scope, tasks, profile } = event.notification.data ?? {};
  const act = event.action && Array.isArray(tasks) ? { type: 'care-act', action: event.action, tasks, profile } : null;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      if (open) { if (act) open.postMessage(act); return open.focus(); }
      if (!act) return self.clients.openWindow(url);
      // The address stays plain: whoever writes a link must not be able to mark an intake.
      return caches.open('care-act').then((c) => c.put('care-act', new Response(JSON.stringify(act)))).then(() => self.clients.openWindow(url));
    }),
  );
});
