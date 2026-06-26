import assert from "node:assert/strict";
import test from "node:test";
import { calculateRouteAlternatives, geocodeCity } from "./mapApi";

const start = { lat: 53.9, lon: 27.55 };
const end = { lat: 53.91, lon: 27.58 };

test("geocodes through same-origin Belarus proxy", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({
      hit: { lat: "53.9006", lon: "27.5590", display_name: "Minsk, Belarus" },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    const coordinates = await geocodeCity("Minsk");
    assert.match(requestedUrl, /^\/api\/geocode\?q=/);
    assert.deepEqual(coordinates, { lat: 53.9006, lon: 27.559 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("uses same-origin transit gateway and preserves OTP route", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({
      routes: [{
        distance: 4200,
        duration: 900,
        geometry: [[53.9, 27.55], [53.91, 27.58]],
        instructions: [{
          type: "transit",
          mode: "bus",
          line: "100",
          distance: 4200,
          duration: 900,
          geometry: [[53.9, 27.55], [53.91, 27.58]],
        }],
      }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    const routes = await calculateRouteAlternatives(start, end, "transit");
    assert.equal(requestedUrl, "/api/routing/transit");
    assert.equal(routes.length, 1);
    assert.equal(routes[0].mode, "transit");
    assert.equal(routes[0].instructions?.[0].line, "100");
    assert.equal(routes[0].fallback, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("marks driving route explicitly when OTP gateway is unavailable", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(
        JSON.stringify({ routes: [], failureReason: "otp-unavailable" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({
      routes: [{
        distance: 5000,
        duration: 600,
        geometry: { coordinates: [[27.55, 53.9], [27.58, 53.91]] },
      }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    const routes = await calculateRouteAlternatives(start, end, "transit");
    assert.equal(calls, 2);
    assert.equal(routes.length, 1);
    assert.equal(routes[0].mode, "driving");
    assert.equal(routes[0].fallback, true);
    assert.equal(routes[0].fallbackReason, "otp-unavailable");
    assert.equal(routes[0].instructions?.[0].type, "drive");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("uses walking connector for short trips when walking beats transit", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(
      JSON.stringify({ routes: [], failureReason: "walking-better-than-transit" }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const routes = await calculateRouteAlternatives(
      start,
      { lat: 53.901, lon: 27.551 },
      "transit"
    );
    assert.equal(calls, 1);
    assert.equal(routes.length, 1);
    assert.equal(routes[0].mode, "transit");
    assert.equal(routes[0].instructions?.[0].type, "walk");
    assert.equal(routes[0].fallback, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
