self.addEventListener("push", (e) => {
  let d = { title: "Tryumph Gym", body: "Your class is starting" };
  try {
    d = { ...d, ...e.data.json() };
  } catch {}
  const tag =
    typeof d.tag === "string" && /^[a-f0-9]{32}$/i.test(d.tag)
      ? d.tag
      : undefined;
  e.waitUntil(
    self.registration.showNotification(d.title, {
      body: d.body,
      data: { url: d.url || "/live" },
      ...(tag ? { tag, renotify: false } : {}),
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data?.url || "/live"));
});
