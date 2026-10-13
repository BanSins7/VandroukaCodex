// Regression gate for shared responsive navigation and overlay contracts.
// Runtime touch/visual checks remain in qa/e2e/responsive-foundation.spec.mjs.
import fs from "node:fs";
const read = (path) => fs.readFileSync(path, "utf8");
const checks = [
  ["dashboard uses the sidebar-aligned tablet breakpoint", read("client/src/components/AppShellNext.tsx").includes('useMediaQuery("(max-width: 1024px)")')],
  ["dashboard collapses to a single grid column on tablets", read("client/src/app/(app)/AppShell.module.scss").includes("Sidebar is hidden on tablets")],
  ["dashboard tabbar visible through 1024px", /\.mobileTabbar\s*\{[\s\S]*?@media \(max-width: \$bp-lg\)/.test(read("client/src/app/(app)/AppShell.module.scss"))],
  ["dashboard more drawer is a keyboard accessible dialog", read("client/src/components/AppShellNext.tsx").includes('id="dashboard-more-drawer"') && read("client/src/components/AppShellNext.tsx").includes('aria-expanded={moreOpen}')],
  ["trip nav matches the 1024px inclusive compact breakpoint", read("client/src/contexts/TripWorkspaceMobileContext.tsx").includes('useMediaQuery("(max-width: 1024px)")')],
  ["trip off-canvas nav is inert when closed", read("client/src/components/trip-workspace/TripWorkspaceShell.tsx").includes("inert={mobile.isMobile && !mobile.navOpen}")],
  ["trip mobile header exposes expandable navigation", read("client/src/components/trip-workspace/mobile/TripMobileHeader.tsx").includes('aria-controls="trip-workspace-navigation"')],
  ["modal and drawer use shared focus trapping", ["client/src/components/ui/Modal.tsx","client/src/components/ui/Drawer.tsx"].every(path => read(path).includes("useAccessibleOverlay({"))],
  ["shared overlay handles stacked Escape and Tab", read("client/src/hooks/useAccessibleOverlay.ts").includes("overlayStack[overlayStack.length - 1]") && read("client/src/hooks/useAccessibleOverlay.ts").includes('event.key !== "Tab"')],
  ["shared overlays preserve body scroll and prior focus", read("client/src/hooks/useAccessibleOverlay.ts").includes("bodyScrollLocks === 0") && read("client/src/hooks/useAccessibleOverlay.ts").includes("restoreFocus?.isConnected")],
];
let fail = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) fail += 1;
}
if (fail) process.exit(1);
console.log(`Responsive foundation static QA: ${checks.length} checks passed`);
