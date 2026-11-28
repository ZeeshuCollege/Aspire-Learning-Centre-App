self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    if (event.data) {
      payload = event.data.json();
    }
  } catch {
    try {
      payload = { body: event.data ? event.data.text() : '' };
    } catch {
      payload = {};
    }
  }

  const title = payload.title || 'Aspire Learning Centre';
  const body = payload.body || payload.message || 'You have a new update.';
  const noticeId = payload.noticeId ? String(payload.noticeId) : '';
  const category = payload.category ? String(payload.category) : 'General';

  const options = {
    body,
    icon: '/logo.png',
    badge: '/logo.png',
    tag: noticeId || `aspire-${Date.now()}`,
    renotify: true,
    vibrate: [200, 100, 200],
    data: {
      noticeId,
      category,
      url: '/'
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification?.data || {};
  const noticeId = data.noticeId ? String(data.noticeId) : '';
  const category = data.category ? String(data.category) : 'General';

  const targetUrl = new URL('/', self.location.origin);
  if (noticeId) targetUrl.searchParams.set('notifId', noticeId);
  if (category) targetUrl.searchParams.set('notifCategory', category);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.postMessage({
            type: 'ASPIRE_NOTIFICATION_CLICK',
            data: { noticeId, category }
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl.toString());
      }
      return undefined;
    })
  );
});
