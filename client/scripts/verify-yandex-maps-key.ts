import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

function loadEnvFile(path: string) {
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

loadEnvFile(".env.local");
loadEnvFile(".env.production");

const mapsKey = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY?.trim() ?? "";
const raspKey = process.env.YANDEX_RASP_API_KEY?.trim() ?? "";
const diagnostics = {
  variable: "NEXT_PUBLIC_YANDEX_MAPS_API_KEY",
  present: mapsKey.length > 0,
  placeholder: /your_|placeholder|example|xxx/i.test(mapsKey),
  sameAsRaspKey: Boolean(mapsKey && raspKey && mapsKey === raspKey),
  keyLength: mapsKey.length,
  jsApiLoad: "not-run" as "not-run" | "loaded" | "failed",
  masstransitRoute: "not-run" as "not-run" | "loaded" | "failed",
  browserMessages: [] as Array<{ type: string; text: string }>,
};

type ProbeStatus = "loaded" | "failed";
type ProbeResult = { jsApiLoad: ProbeStatus; masstransitRoute: ProbeStatus };

if (mapsKey) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on("console", (message) => diagnostics.browserMessages.push({ type: message.type(), text: message.text() }));
  try {
    const probe = await page.evaluate(async (key): Promise<ProbeResult> => {
      const win = window as typeof window & { ymaps?: any };
      const script = document.createElement("script");
      script.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(key)}&lang=ru_RU`;
      document.head.appendChild(script);
      await new Promise<void>((resolveScript, rejectScript) => {
        script.onload = () => resolveScript();
        script.onerror = () => rejectScript(new Error("script-load-failed"));
      });
      await new Promise<void>((resolveReady) => win.ymaps.ready(resolveReady));
      if (!win.ymaps) return { jsApiLoad: "failed", masstransitRoute: "failed" };
      const route = new win.ymaps.multiRouter.MultiRoute(
        {
          referencePoints: [[53.9312, 27.6467], [53.8961, 27.5478]],
          params: { routingMode: "masstransit" },
        },
        {},
      );
      const status = await new Promise<ProbeStatus>((resolveRoute) => {
        route.model.events.add("requestsuccess", () => resolveRoute("loaded"));
        route.model.events.add("requestfail", () => resolveRoute("failed"));
        setTimeout(() => resolveRoute("failed"), 30_000);
      });
      return { jsApiLoad: "loaded", masstransitRoute: status };
    }, mapsKey);
    diagnostics.jsApiLoad = probe.jsApiLoad;
    diagnostics.masstransitRoute = probe.masstransitRoute;
  } catch {
    diagnostics.jsApiLoad = "failed";
    diagnostics.masstransitRoute = "failed";
  } finally {
    await browser.close();
  }
}

const artifactsDir = resolve("..", "qa", "artifacts", `yandex-maps-key-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(artifactsDir, { recursive: true });
writeFileSync(resolve(artifactsDir, "diagnostics.json"), JSON.stringify(diagnostics, null, 2), "utf8");

const invalidKeyWarning = diagnostics.browserMessages.some((message) => /Invalid API key/i.test(message.text));
console.log(`Yandex Maps key diagnostics: present=${diagnostics.present} sameAsRasp=${diagnostics.sameAsRaspKey} jsApiLoad=${diagnostics.jsApiLoad} masstransitRoute=${diagnostics.masstransitRoute} invalidKeyWarning=${invalidKeyWarning}`);
console.log(`Artifacts: ${artifactsDir}`);

if (!diagnostics.present || diagnostics.placeholder || diagnostics.sameAsRaspKey || diagnostics.jsApiLoad !== "loaded" || diagnostics.masstransitRoute !== "loaded" || invalidKeyWarning) {
  process.exit(2);
}
