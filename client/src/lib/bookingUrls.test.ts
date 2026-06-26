import test from "node:test";
import assert from "node:assert/strict";
import {
  generateBelarusRailUrl,
  generateFlightBookingUrl,
  isBelarusDomesticRoute,
} from "./bookingUrls";

test("recognizes Minsk-Brest as a domestic Belarus route", () => {
  assert.equal(isBelarusDomesticRoute("Минск", "Брест"), true);
});

test("generates Belarus Railway route URL with requested cities and date", () => {
  const url = generateBelarusRailUrl({
    origin: "Минск",
    destination: "Брест",
    departDate: "2026-11-25",
  });
  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.hostname, "pass.rw.by");
  assert.equal(parsed.searchParams.get("from"), "Минск-Пассажирский");
  assert.equal(parsed.searchParams.get("to"), "Брест-Центральный");
  assert.equal(parsed.searchParams.get("date"), "2026-11-25");
});

test("keeps Aviasales for international flights", () => {
  const url = generateFlightBookingUrl({
    origin: "Минск",
    destination: "Берлин",
    departDate: "2026-11-25",
  });
  assert.match(url ?? "", /^https:\/\/www\.aviasales\.com\/search\/MSQ251126BER/);
});
