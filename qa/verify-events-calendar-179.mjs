import fs from "node:fs";
import path from "node:path";

const read = (file) => fs.readFileSync(file, "utf8");
const data = JSON.parse(read("client/src/landing/data/allEvents179.json"));
const source = read("client/src/landing/data/eventsData.ts");
const landing = read("client/src/landing/pages/Events.tsx");
const landingSection = read("client/src/landing/components/EventsSection.tsx");
const detail = read("client/src/landing/pages/EventDetail.tsx");
const dashboard = read("client/src/components/screens/DashboardEventsScreen.tsx");

const checks = [];
function check(name, ok, extra = "") {
  if (!ok) {
    console.error(`FAIL ${name}${extra ? ` — ${extra}` : ""}`);
    process.exitCode = 1;
  } else {
    checks.push(name);
    console.log(`PASS ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

check("complete event snapshot has 179 rows", data.count === 179 && data.events.length === 179, `count=${data.events.length}`);
check("source indexes 1..179 stay ordered", data.events.every((e, i) => e.sourceRow === i + 1 && e.sourceIndex === i + 1));
check("140 supplied photos are assigned", data.events.filter((e) => Boolean(e.image)).length === 140);
check("39 events intentionally have no photo", data.events.filter((e) => !e.image).length === 39);
check("all assigned local event photos exist", data.events.filter((e) => e.image).every((e) => fs.existsSync(path.join("client/public", e.image.replace(/^\//, "")))));
check("public calendar reads complete snapshot", source.includes('completeDocument from "./allEvents179.json"') && source.includes("completeEvents.map"));
check("legacy curated source remains for release QA compatibility", source.includes("const curatedEvents = curatedDocument.events"));
check("landing cards use black fallback", landing.includes('bg-black') && landing.includes('Фото отсутствует'));
check("landing homepage calendar uses black fallback", landingSection.includes('bg-black') && landingSection.includes('Фото отсутствует') && landingSection.includes('onError={(imageEvent)'));
check("event detail uses black fallback", detail.includes('bg-black') && detail.includes('Фото отсутствует'));
check("dashboard cards use black fallback", dashboard.includes("imagePlaceholder"));

if (process.exitCode) process.exit(process.exitCode);
console.log(`Complete calendar part 1 QA passed: ${checks.length}/${checks.length}`);
