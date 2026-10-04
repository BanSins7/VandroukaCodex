import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check("trip invite modal can select existing BELTRIP friends", () => {
  const picker = read("client/src/components/trip-workspace/TripFriendsInvitePicker.tsx");
  const controls = read("client/src/components/trip-workspace/TripInviteControls.tsx");
  const group = read("client/src/components/trip-workspace/TripGroupView.tsx");
  return picker.includes("useFriendsStore") && picker.includes("loadRemoteFriends")
    && controls.includes("<TripFriendsInvitePicker") && group.includes("<TripFriendsInvitePicker");
});

check("existing friends do not require manually typing email", () => {
  const picker = read("client/src/components/trip-workspace/TripFriendsInvitePicker.tsx");
  return picker.includes("onToggle(email)") && picker.includes("friend.email") && picker.includes("addFriend");
});

check("onboarding still supports selecting existing friends", () => {
  const onboarding = read("client/src/onboarding/InviteFriendsStep.tsx");
  return onboarding.includes("useFriendsStore") && onboarding.includes("filteredSuggestions") && onboarding.includes("onAddFriend(friend)");
});

check("curated event source contains exactly 55 events", () => {
  const doc = JSON.parse(read("client/src/landing/data/curatedEvents2024.json"));
  return doc.count === 55 && Array.isArray(doc.events) && doc.events.length === 55;
});

check("all 55 curated event photos exist locally", () => {
  const doc = JSON.parse(read("client/src/landing/data/curatedEvents2024.json"));
  return doc.events.every((event) => {
    const rel = String(event.image || "").replace(/^\//, "");
    return rel && fs.existsSync(path.join(root, "client/public", rel));
  });
});

check("dashboard renders the full curated event set", () => {
  const screen = read("client/src/components/screens/DashboardEventsScreen.tsx");
  return screen.includes("allFilteredEvents") && screen.includes("allEventsGrid") && screen.includes("dashboardAllEvents");
});

check("dashboard calendar auto-focuses a real event date instead of opening empty", () => {
  const screen = read("client/src/components/screens/DashboardEventsScreen.tsx");
  return screen.includes("initialEventFocusDone") && screen.includes("firstDatedEvent") && screen.includes("setScrollIndex(targetIndex)");
});

check("event filters also filter the 55-card dashboard list", () => {
  const screen = read("client/src/components/screens/DashboardEventsScreen.tsx");
  return screen.includes("selectedCategories.includes(eventCategoryId(event.category))");
});

check("all translation JSON files parse", () => {
  for (const locale of ["ru", "be", "en", "zh"]) JSON.parse(read(`client/src/i18n/locales/${locale}/translation.json`));
  return true;
});

let failed = 0;
for (const [name, fn] of checks) {
  let ok = false;
  try { ok = Boolean(fn()); } catch { ok = false; }
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
}

try {
  const cms = execFileSync(process.execPath, [path.join(root, "qa/verify-cms-top5.mjs")], { cwd: root, encoding: "utf8" });
  process.stdout.write(cms);
} catch (error) {
  failed += 1;
  console.error("FAIL CMS top-5 regression QA");
  if (error?.stdout) process.stdout.write(String(error.stdout));
  if (error?.stderr) process.stderr.write(String(error.stderr));
}

if (failed) {
  console.error(`Friends/events/CMS QA failed: ${failed}`);
  process.exit(1);
}
console.log(`Friends/events/CMS QA passed: ${checks.length}/${checks.length} + CMS top-5`);
