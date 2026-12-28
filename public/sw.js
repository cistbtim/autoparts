// Shows push notices and opens the job when one is tapped. It stores no pages, so nobody can get stuck on an old version.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* show the plain notice below */ }
  e.waitUntil(self.registration.showNotification(d.title || "VelGenius", {
    body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "icons/icon-192.png", badge: "icons/badge-96.png", data: { job: d.job || null },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const job = e.notification.data?.job || null;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Customer and supplier pages have their own word after the "?"; those are not the staff app
    const app = open.find((c) => [...new URL(c.url).searchParams.keys()].every((k) => ["wsjob", "_r", "ws_login"].includes(k)));
    if (app) {
      await app.focus().catch(() => {});
      if (job) app.postMessage({ type: "open-job", job });
      return;
    }
    await self.clients.openWindow(job ? `./?wsjob=${encodeURIComponent(job)}` : "./");
  })());
});
