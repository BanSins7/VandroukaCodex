import { useEffect, useState } from "react";
import type { AppEvent } from "../data/eventsData";

export function useCmsEvents(fallback: AppEvent[]) {
  const [events, setEvents] = useState<AppEvent[]>(fallback);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/cms/events", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (payload?.available === true && Array.isArray(payload.events)) {
          setEvents(payload.events);
        }
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") {
          console.warn("[landing/events] CMS fallback", error);
        }
      });
    return () => controller.abort();
  }, []);

  return events;
}
