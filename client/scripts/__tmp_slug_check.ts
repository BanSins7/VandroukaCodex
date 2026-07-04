import { generateTransportBookingUrl } from "../src/lib/bookingUrls";

const tests = [
  ["Novogrudok", "Bereza"],
  ["Minsk", "Dzerzhinsk"],
  ["Korelichi", "Novogrudok"],
  ["Bereza", "Ivanovo"],
  ["Ivanovo", "Drogichin"],
] as const;

for (const [from, to] of tests) {
  const url = generateTransportBookingUrl({ mode: "bus", from, to, departDate: "2026-07-15", passengers: 1 });
  console.log(`${from} -> ${to}: ${url ?? "<null>"}`);
}
