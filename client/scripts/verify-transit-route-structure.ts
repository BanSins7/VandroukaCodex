import { validateTransitRoute, type TransitRoute } from "../src/lib/transitRouteModel";

const route: TransitRoute = {
  mode: "transit",
  source: "combined",
  status: "confirmed",
  from: { name: "National Library of Belarus", coordinates: [53.9312, 27.6467] },
  to: { name: "Brest Fortress", coordinates: [52.0833, 23.7642] },
  departureTime: "2026-07-20T03:25:00+03:00",
  arrivalTime: "2026-07-20T09:28:00+03:00",
  durationMinutes: 363,
  segments: [
    {
      mode: "metro",
      source: "yandex-maps",
      from: { name: "National Library of Belarus", coordinates: [53.9312, 27.6467] },
      to: { name: "Minsk-Passazhirsky", coordinates: [53.8906, 27.5505] },
      departureTime: "2026-07-20T03:25:00+03:00",
      arrivalTime: "2026-07-20T03:50:00+03:00",
      durationMinutes: 25,
      routeName: "Minsk metro",
      geometry: [[53.9312, 27.6467], [53.8906, 27.5505]],
    },
    {
      mode: "train",
      source: "yandex-rasp",
      from: { name: "Минск-Пасс.", coordinates: [53.8906, 27.5505] },
      to: { name: "Брест-Центр.", coordinates: [52.1005, 23.6877] },
      departureTime: "2026-07-20T04:02:00+03:00",
      arrivalTime: "2026-07-20T09:13:00+03:00",
      durationMinutes: 311,
      routeName: "Минск — Брест",
      geometry: [[53.8906, 27.5505], [52.1005, 23.6877]],
    },
    {
      mode: "walk",
      source: "yandex-maps",
      from: { name: "Брест-Центр.", coordinates: [52.1005, 23.6877] },
      to: { name: "Brest Fortress", coordinates: [52.0833, 23.7642] },
      departureTime: "2026-07-20T09:13:00+03:00",
      arrivalTime: "2026-07-20T09:28:00+03:00",
      durationMinutes: 15,
      geometry: [[52.1005, 23.6877], [52.0833, 23.7642]],
    },
  ],
};

const errors = validateTransitRoute(route);
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`Transit structure OK: ${route.segments.map((segment) => segment.mode).join(" -> ")}`);
