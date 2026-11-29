export const SERVICE_WORKER_JS = `
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  const title = data.title || "PixCode";
  const options = {
    body: data.body || "Open PixCode Remote to continue.",
    tag: data.tag || "pixcode-remote",
    renotify: true,
    data: { url: data.url || "/remote/v4" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/remote/v4";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes("/remote/")) return client.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
`;
