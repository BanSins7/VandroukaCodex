import fs from "node:fs";
const read = path => fs.readFileSync(path, "utf8");
const tests = [
 ["landing stylesheet ordered after generated CSS", read("client/src/app/(landing)/layout.tsx").includes("/landing/public-responsive.css")],
 ["responsive stylesheet exists", fs.existsSync("client/public/landing/public-responsive.css")],
 ["landing mobile navigation is accessible", read("client/src/landing/components/Header.tsx").includes('aria-controls="beltrip-landing-menu"')],
 ["landing nav closes on Escape", read("client/src/landing/components/Header.tsx").includes('e.key !== "Escape"')],
 ["landing footer wraps long legal text", read("client/src/landing/components/Footer.tsx").includes("beltrip-footer-requisites")],
 ["hero honors reduced motion and Save-Data", read("client/src/landing/components/Hero.tsx").includes("saveData")],
 ["mobile feature cards replace viewport-locked animation", read("client/src/landing/components/Section3.tsx").includes("beltrip-features-mobile")],
 ["places carousel touch gesture", read("client/src/landing/components/Section2.tsx").includes("onTouchEnd={onTouchEnd}")],
 ["both event calendars support touch", ["client/src/landing/components/EventsSection.tsx","client/src/landing/pages/Events.tsx"].every(p=>read(p).includes("useLandingDateSwipe"))],
 ["journal has narrow viewport grid", ["client/src/landing/components/JournalSection.tsx","client/src/landing/pages/Journal.tsx"].every(p=>read(p).includes("beltrip-landing-journal-grid"))],
 ["catalog input has iOS 16px font", read("client/src/components/screens/CatalogScreenClient.module.scss").includes("font-size: 16px;")],
 ["comparison tables keep local scroll", read("client/src/components/pages/TariffsContent.module.scss").includes(".comparisonTableWrapper { max-width: 100%; }")],
 ["public CMS inputs touch-ready", read("client/src/components/pages/PublicPage.module.scss").includes("font-size: 16px;")],
 ["public nav supports Escape", read("client/src/components/PublicLayout.tsx").includes('event.key === "Escape"')],
];
let failures = 0;
for (const [label,ok] of tests) { console.log((ok?"PASS":"FAIL")+" "+label); if (!ok) failures++; }
if (failures) process.exit(1);
console.log("Public responsive static QA: "+tests.length+" checks passed");
