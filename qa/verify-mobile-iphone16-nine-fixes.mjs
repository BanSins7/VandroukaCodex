// Regression checks for iPhone-only landing/calendar/chat fixes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");
const landing = read("client/public/landing/public-responsive.css");
const hero = read("client/src/landing/components/Hero.tsx");
const header = read("client/src/landing/components/Header.tsx");
const events = read("client/src/landing/components/EventsSection.tsx");
const allEvents = read("client/src/landing/pages/Events.tsx");
const chat = read("client/src/components/GroupChat.module.scss");
const nav = read("client/src/components/trip-workspace/TripWorkspaceShell.module.scss");
const dashboard = read("client/src/components/screens/DashboardEventsScreen.tsx");
const dashboardCss = read("client/src/components/screens/DashboardEventsScreen.module.scss");
const brand = read("client/src/screens/PersonalSessionPage.tsx");
const brandStyle = read("client/src/screens/PersonalSessionPage.module.scss");
const checks = [
  [header.includes("beltrip-landing-header-home") && landing.includes("min-width: 44px"), "Header tap target"],
  [hero.includes("beltrip-mobile-hero-logo") && landing.includes("top: 83px"), "Hero overlay logo"],
  [landing.includes("filter: none !important") && landing.includes("rgba(0, 0, 0, 0.40)"), "Hero unaffected by light mode"],
  [[events, allEvents].every((s) => s.includes("beltrip-date-selector") && s.includes("beltrip-date-weekday")), "Both mobile date selectors"],
  [[events, allEvents].every((s) => s.includes("beltrip-event-cards")), "Both event grids"],
  [[events, allEvents].every((s) => !s.includes("beltrip-annual-date-badge") && s.includes("beltrip-annual-date-notice") && s.includes("annualEventDateNotice(locale)")), "Public annual notices outside cards at all widths"],
  [!dashboard.includes("className={styles.mobileAnnualNotice}") && !dashboardCss.includes(".mobileAnnualNotice") && dashboard.includes("annualEventDateNotice(locale)"), "Dashboard retains one notice outside cards"],
  [events.includes("beltrip-landing-events-layout") && landing.includes(".beltrip-landing-events-results") && landing.includes("grid-row: 2;") && landing.includes("align-self: center;"), "Landing cards and calendar wheel share a centered desktop grid row"],
  [read("client/src/landing/components/Section2.tsx").includes("beltrip-place-card-title") && landing.includes("8.2cqw") && landing.includes("overflow-wrap: break-word;"), "Place titles fit available card width"],
  [brand.includes("BELTRIPPLANNER</span>") && brandStyle.includes(".phoneBrand { display: inline; }"), "Phone-only BELTRIPPLANNER"],
  [chat.includes(".tripMessenger .emojiPickerPopup") && chat.includes("position: fixed;") && chat.includes("max-height: min(440px, 60dvh)"), "Emoji picker fits phone"],
  [chat.includes(".tripMessenger .textarea") && chat.includes("align-self: center"), "Composer centered"],
  [nav.includes("padding-top: calc(28px + env(safe-area-inset-top, 0px))"), "Phone drawer spacing"],
  [landing.includes("@media (max-width: 480px)") && brandStyle.includes("@media (max-width: 480px)") && chat.includes("@media (max-width: 480px)"), "Phone media boundaries"],
];
for (const [ok, name] of checks) { assert.ok(ok, name); console.log("PASS", name); }
console.log("Mobile iPhone 16 static regression checks passed.");
