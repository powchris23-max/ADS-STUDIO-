// Firebase Cloud Messaging background notification worker for Nexify
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'Nexify', body: event.data.text() } };
  }
  const title = payload?.notification?.title || 'Nexify';
  const options = {
    body: payload?.notification?.body || 'You have a new update on Nexify.',
    icon: '/icon.svg',
    badge: '/icon.svg',
    data: payload?.data || {},
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('/');
    })
  );
});
