import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] ??= value;
  }
}

const cases = [
  { name: "minsk-national-library-to-independence-square", from: [53.9312, 27.6467], to: [53.8961, 27.5478], routeRequired: true },
  { name: "minsk-railway-station-to-victory-square", from: [53.8906, 27.5505], to: [53.9086, 27.5756], routeRequired: true },
  { name: "minsk-ground", from: [53.8905, 27.5418], to: [53.8589, 27.4483], routeRequired: true },
  { name: "regional-grodno", from: [53.6694, 23.8131], to: [53.6789, 23.8295], routeRequired: true },
  { name: "small-city-mir", from: [53.4517, 26.4677], to: [53.4504, 26.4729], routeRequired: false },
];

loadEnvFile(resolve("client", ".env.local"));

const apiKey = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY?.trim();
if (!apiKey) {
  console.error("NEXT_PUBLIC_YANDEX_MAPS_API_KEY is not configured");
  process.exit(1);
}

const artifactsDir = resolve("qa", "artifacts", `yandex-city-transit-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(artifactsDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(45000);
const browserMessages = [];
page.on("console", (message) => {
  browserMessages.push({ type: message.type(), text: message.text() });
});
page.on("pageerror", (error) => {
  browserMessages.push({ type: "pageerror", text: error.message });
});

const result = await page.evaluate(
  async ({ key, cases }) => {
    const script = document.createElement("script");
    script.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(key)}&lang=ru_RU`;
    document.head.appendChild(script);
    await new Promise((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Yandex Maps JS API failed to load"));
    });
    await new Promise((resolve) => window.ymaps.ready(resolve));

    const container = document.createElement("div");
    container.id = "map";
    container.style.width = "1000px";
    container.style.height = "700px";
    document.body.appendChild(container);
    const map = new window.ymaps.Map("map", { center: [53.9, 27.55], zoom: 11, controls: [] });

    const serializeProperties = (obj) => {
      const props = obj?.properties;
      const all = props?.getAll?.() ?? {};
      return {
        ...all,
        text: props?.get?.("text"),
        type: props?.get?.("type"),
        transports: props?.get?.("transports"),
        distance: props?.get?.("distance"),
        duration: props?.get?.("duration"),
      };
    };

    const formatError = (error) => {
      if (error instanceof Error) return { message: error.message, stack: error.stack };
      const props = {};
      for (const key of ["message", "name", "status", "statusText", "text", "error"]) {
        try {
          const value = error?.[key];
          if (value !== undefined) props[key] = typeof value === "function" ? value.call(error) : value;
        } catch {}
      }
      try {
        const json = JSON.stringify(error);
        if (json && json !== "{}") props.json = json;
      } catch {}
      return Object.keys(props).length > 0 ? props : { message: String(error) };
    };

    const waitForRoute = (multiRoute) => new Promise((resolve) => {
      const model = multiRoute.model;
      const finish = (status, event) => {
        resolve({
          status,
          error: status === "requestfail" ? formatError(event?.get?.("error")) : undefined,
        });
      };
      model.events.add("requestsuccess", (event) => finish("requestsuccess", event));
      model.events.add("requestfail", (event) => finish("requestfail", event));
      setTimeout(() => finish("timeout"), 30000);
    });

    const runCase = async (item) => {
      const route = new window.ymaps.multiRouter.MultiRoute(
        {
          referencePoints: [item.from, item.to],
          params: { routingMode: "masstransit" },
        },
        {
          boundsAutoApply: true,
        },
      );
      map.geoObjects.removeAll();
      map.geoObjects.add(route);
      const request = await waitForRoute(route);
      await new Promise((resolve) => setTimeout(resolve, 500));

      const active = route.getActiveRoute?.();
      const activeData = serializeProperties(active);
      const paths = [];
      active?.getPaths?.().each?.((path) => {
        const segments = [];
        path.getSegments?.().each?.((segment) => segments.push(serializeProperties(segment)));
        paths.push({ path: serializeProperties(path), segments });
      });

      const directSegments = [];
      active?.getSegments?.().each?.((segment) => directSegments.push(serializeProperties(segment)));

      return { name: item.name, routeRequired: item.routeRequired, request, active: activeData, paths, directSegments };
    };

    const outputs = [];
    for (const item of cases) {
      try {
        outputs.push(await runCase(item));
      } catch (error) {
        outputs.push({ name: item.name, routeRequired: item.routeRequired, error: formatError(error) });
      }
    }
    return outputs;
  },
  { key: apiKey, cases },
);

await page.screenshot({ path: resolve(artifactsDir, "city-transit.png"), fullPage: true });
await browser.close();

writeFileSync(resolve(artifactsDir, "city-transit.json"), JSON.stringify({ result, browserMessages }, null, 2), "utf8");

let failures = 0;
for (const item of result) {
  const pathCount = item.paths?.length ?? 0;
  const directCount = item.directSegments?.length ?? 0;
  const hasRoute = pathCount > 0 || directCount > 0;
  const ok = item.routeRequired ? hasRoute : !item.error;
  const errorMessage = item.error ?? item.request?.error;
  console.log(`${ok ? "PASS" : "FAIL"} ${item.name} paths=${pathCount} directSegments=${directCount}${errorMessage ? ` error=${JSON.stringify(errorMessage)}` : ""}`);
  if (!ok) failures += 1;
}

console.log(`Artifacts: ${artifactsDir}`);
if (failures > 0) process.exit(1);
