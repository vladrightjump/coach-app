// Shows notices, and opens the right page when one is tapped. It keeps nothing offline but the address of the group's icon.
const icon = () => caches.match('/look-icon').then((kept) => kept?.text()).catch(() => undefined);
addEventListener('push', (event) => {
  const { title = 'Coach App', path = '/' } = event.data?.json() ?? {};
  event.waitUntil(icon().then((own) => registration.showNotification(title, { icon: own ?? '/icon-192.png', badge: '/icon-192.png', tag: path, data: path })));
});
addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data ?? '/', location.origin);
  if (url.origin !== location.origin) return;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (open) => {
      const app = open[0];
      if (!app) return clients.openWindow(url.href);
      await app.focus();
      // The page moves by itself, so nothing that was typed is lost by a reload.
      app.postMessage({ open: url.pathname + url.search });
    }),
  );
});
