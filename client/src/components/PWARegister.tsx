"use client";

import { useEffect } from "react";

export function PWARegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    // В dev сервис-воркер кеширует HTML и возвращает старые ссылки на JS-чанки,
    // которые рендерятся с заглушкой «Загрузка…». Поэтому в dev: снимаем регистрацию
    // и чистим кеши, а в prod — регистрируем как обычно.
    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister().catch(() => {}));
      });
      if ("caches" in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k).catch(() => {})));
      }
      return;
    }

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        registration.update().catch(() => {});
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          // The first installation has nothing to replace: reloading would only
          // interrupt a new visitor. An update still reloads the open page.
          if (!worker || !registration.active) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "activated" && navigator.serviceWorker.controller) {
              window.location.reload();
            }
          });
        });
      })
      .catch(() => {
        // SW registration failed — app works normally without offline support
      });
  }, []);
  return null;
}
