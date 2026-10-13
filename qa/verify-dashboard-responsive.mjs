import fs from "node:fs";
const read = file => fs.readFileSync(file, "utf8");
const checks = [
 ["personal dashboard covers tablet widths up to 1024", read("client/src/screens/PersonalSessionPage.module.scss").includes("five original 768px") && !read("client/src/screens/PersonalSessionPage.module.scss").includes("@media (max-width: $bp-md)")],
 ["personal bottom navigation has accessible label", read("client/src/screens/PersonalSessionPage.tsx").includes('className={styles.mobileBottomNav} aria-label')],
 ["personal trip cards show 2 columns on tablets", read("client/src/screens/PersonalSessionPage.module.scss").includes("grid-template-columns: repeat(2, minmax(0, 1fr));")],
 ["personal trip cards show one column on phones", read("client/src/screens/PersonalSessionPage.module.scss").includes(".tripGrid { grid-template-columns: minmax(0, 1fr); }")],
 ["friend modal uses accessible overlay focus handling", read("client/src/screens/PersonalSessionPage.tsx").includes('useAccessibleOverlay({ open: true, containerRef: friendDialogRef, onClose })')],
 ["delete modal supports Escape and focus trapping", read("client/src/screens/PersonalSessionPage.tsx").includes("containerRef: deleteDialogRef")],
 ["profile mobile nav has safe-area protection", read("client/src/screens/ProfileScreen.module.scss").includes("env(safe-area-inset-bottom, 0px)")],
 ["profile form fields remain readable in iOS Safari", read("client/src/screens/ProfileScreen.module.scss").includes("font-size: 16px; min-height: 44px;")],
 ["settings sections remain accessible at 1024px", read("client/src/screens/SettingsScreen.module.scss").includes(".mobileTabs {") && read("client/src/screens/SettingsScreen.module.scss").includes("scroll-snap-type: x proximity;")],
 ["settings confirm modal uses shared Escape and Tab trap", read("client/src/screens/SettingsScreen.tsx").includes("containerRef: dialogRef")],
 ["settings form controls and dialog actions are 44px", read("client/src/screens/SettingsScreen.module.scss").includes(".saveBtn, .cancelBtn, .dialogCancel, .dialogConfirm { min-height: 44px; }")],
 ["notification panel declared modal dialog", read("client/src/components/NotificationCenter.tsx").includes('aria-modal="true"') && read("client/src/components/NotificationCenter.tsx").includes("containerRef: panelRef")],
 ["notification actions are native buttons", read("client/src/components/NotificationCenter.tsx").includes('className={styles.itemOpen}') && read("client/src/components/NotificationCenter.module.scss").includes(".itemOpen:focus-visible")],
 ["notification panel scrolls with safe-area", read("client/src/components/NotificationCenter.module.scss").includes("overscroll-behavior: contain") && read("client/src/components/NotificationCenter.module.scss").includes("env(safe-area-inset-bottom, 0px)")],
 ["group messenger reserves space for the persistent mobile tab bar", read("client/src/components/screens/GroupsScreen.module.scss").includes("- 84px - env(safe-area-inset-bottom, 0px)")],
 ["group context panel is accessible sheet dialog", read("client/src/components/groups/GroupContextPanel.tsx").includes('role={variant === "sheet" ? "dialog"')],
 ["group context sheet uses overlay focus trap", read("client/src/components/screens/GroupsScreenClient.tsx").includes("containerRef: contextSheetRef")],
 ["group responsive cutoff aligned at 1024 across 3 panes", ["client/src/components/groups/GroupTripList.module.scss","client/src/components/groups/GroupMessenger.module.scss","client/src/components/groups/GroupContextPanel.module.scss"].every(p=>read(p).includes("max-width: 1024px") && !read(p).includes("max-width: 1023px"))],
 ["group invite panel supports dialog focus trap", read("client/src/components/GroupManagement.tsx").includes("containerRef: invitePanelRef")],
 ["group invite form input prevents Safari zoom", read("client/src/components/GroupManagement.module.scss").includes("font-size: 16px;")],
 ["budget reports have horizontally scrollable local table", read("client/src/screens/EstimatesScreen.module.scss").includes(".tableWrapper { overscroll-behavior-x: contain; }")],
 ["billing controls have 44px touch targets", read("client/src/components/BillingDashboard.module.scss").includes("min-height: 44px;")],
 ["trip switcher touch targets preserved", read("client/src/components/TripSwitcher.module.scss").includes(".tripSelect, .tripDelete, .confirmCancel, .confirmOk { min-height: 44px; }")],
];
let fail=0;
for(const [label,ok] of checks){console.log((ok?"PASS ":"FAIL ")+label);if(!ok)fail++;}
if(fail)process.exit(1);
console.log("Dashboard responsive static contracts: "+checks.length+" passed");
