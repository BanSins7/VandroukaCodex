import fs from "node:fs";
const read = path => fs.readFileSync(path, "utf8");
const checks = [
 ["mobile workspace context uses platform 1024px cutoff", read("client/src/contexts/TripWorkspaceMobileContext.tsx").includes('useMediaQuery("(max-width: 1024px)")')],
 ["trip shell drawer uses compact 1024px boundary", !read("client/src/components/trip-workspace/TripWorkspaceShell.module.scss").includes("@media (max-width: $bp-md)") && read("client/src/components/trip-workspace/TripWorkspaceShell.module.scss").includes("@media (max-width: $bp-lg)")],
 ["trip sidebar traps focus and is inert while closed", read("client/src/components/trip-workspace/TripWorkspaceShell.tsx").includes("useAccessibleOverlay({") && read("client/src/components/trip-workspace/TripWorkspaceShell.tsx").includes("inert={mobile.isMobile && !mobile.navOpen}")],
 ["trip header becomes available at 1024px", read("client/src/components/trip-workspace/mobile/TripMobileHeader.module.scss").includes("@media (max-width: $bp-lg)") && !read("client/src/components/trip-workspace/mobile/TripMobileHeader.module.scss").includes("@media (max-width: $bp-md)")],
 ["trip nav links have 44px tap heights", read("client/src/components/trip-workspace/TripWorkspaceNav.module.scss").includes(".tripCurrent, .newTripButton, .link, .backLink, .inviteBtn, .tripItem { min-height: 44px; }")],
 ["chat mobile menu aligned with trip context", read("client/src/components/trip-workspace/TripChatView.tsx").includes("mobile.openNav")],
 ["chat participant sheet uses accessible focus trapping", read("client/src/components/trip-workspace/TripChatView.tsx").includes("containerRef: participantsSheetRef") && read("client/src/components/trip-workspace/TripChatParticipantsPanel.tsx").includes('role={variant === "sheet" ? "dialog"')],
 ["chat participant panel aligned at 1024px", !read("client/src/components/trip-workspace/TripChatParticipantsPanel.module.scss").includes("@media (max-width: $bp-lg - 1)") && read("client/src/components/trip-workspace/TripChatParticipantsPanel.module.scss").includes("min-width: 1025px")],
 ["trip chat composer uses iOS-safe 16px text", read("client/src/components/GroupChat.module.scss").includes(".tripMessenger .textarea { min-width: 0; max-width: 100%; font-size: 16px; }")],
 ["trip chat composer action areas are 44px", read("client/src/components/GroupChat.module.scss").includes(".tripMessenger .sendButton, .tripMessenger .mentionButton")],
 ["calendar scroll is local and snap-aware", read("client/src/components/trip-workspace/TripCalendarView.module.scss").includes("scroll-snap-type: x proximity")],
 ["calendar scrolling region keyboard accessible", read("client/src/components/trip-workspace/TripCalendarView.tsx").includes('aria-label={monthLabel}') && read("client/src/components/trip-workspace/TripCalendarView.tsx").includes("tabIndex={0}")],
 ["calendar navigation and delete target touch-sized", read("client/src/components/trip-workspace/TripCalendarView.module.scss").includes(".eventDelete { width: 44px; height: 44px;")],
 ["budget has tablet single-column layout", read("client/src/components/trip-workspace/TripBudgetView.module.scss").includes(".grid { grid-template-columns: minmax(0, 1fr); }")],
 ["budget fields prevent zoom and ledger wraps", read("client/src/components/trip-workspace/TripBudgetView.module.scss").includes("font-size: 16px; min-height: 44px;") && read("client/src/components/trip-workspace/TripBudgetView.module.scss").includes(".ledgerRow { align-items: flex-start; flex-direction: column; }")],
 ["group tablet cards and phone single-column cards", read("client/src/components/trip-workspace/TripGroupView.module.scss").includes(".memberGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }") && read("client/src/components/trip-workspace/TripGroupView.module.scss").includes(".memberGrid { grid-template-columns: minmax(0, 1fr); }")],
 ["group email invite removal is keyboard-labelled", read("client/src/components/trip-workspace/TripGroupView.tsx").includes('aria-label={`${t("common.delete")}: ${email}`}')],
 ["group member buttons and invite controls touch sized", read("client/src/components/trip-workspace/TripGroupView.module.scss").includes(".removeBtn, .sheetClose, .emailList li button { width: 44px; height: 44px")],
 ["trip settings mobile tabs are keyboard operable", read("client/src/components/trip-workspace/TripSettingsView.tsx").includes('event.key === "ArrowRight"') && read("client/src/components/trip-workspace/TripSettingsView.tsx").includes("tabIndex={activeSection === key ? 0 : -1}")],
 ["trip settings form fields and tabs touch sized", read("client/src/components/trip-workspace/TripSettingsView.module.scss").includes(".mobileTab { min-height: 44px;") && read("client/src/components/trip-workspace/TripSettingsView.module.scss").includes("font-size: 16px; min-height: 44px;")],
 ["shared responsive foundation regression updated", read("qa/verify-responsive-foundation.mjs").includes('useMediaQuery("(max-width: 1024px)")')],
 ["shared Playwright boundary includes 1024 and 1025", read("qa/e2e/responsive-foundation.spec.mjs").includes("767, 768, 820, 1024, 1025")],
 ["Trip mobile tests cover 320 through 1025", read("qa/e2e/trip-workspace-responsive.spec.mjs").includes("320,360,390,600,768,820,1024,1025")],
];
let failures=0;
for(const [description, ok] of checks){console.log((ok?"PASS ":"FAIL ")+description);if(!ok)failures++;}
if(failures)process.exit(1);
console.log("Trip workspace responsive static QA: "+checks.length+" checks passed");
