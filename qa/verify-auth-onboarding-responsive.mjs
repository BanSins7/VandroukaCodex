import fs from "node:fs";
const read = path => fs.readFileSync(path, "utf8");
const checks = [
 ["auth shell uses focus-aware virtual keyboard scrolling", read("client/src/components/auth/AuthPageShell.tsx").includes("useMobileFieldVisibility(contentRef)")],
 ["shared keyboard hook limits scrolling to covered inputs", read("client/src/hooks/useMobileFieldVisibility.ts").includes("container.contains(active)") && read("client/src/hooks/useMobileFieldVisibility.ts").includes('window.visualViewport?.addEventListener("resize"')],
 ["auth input typography prevents iOS zoom", read("client/src/components/auth/AuthPageShell.module.scss").includes("font-size: 16px;")],
 ["auth viewport does not lock the form on short landscape screens", read("client/src/components/auth/AuthPageShell.module.scss").includes("@media (max-height: 580px)")],
 ["login error messages exposed to assistive tech", read("client/src/components/SimpleLoginScreen.tsx").includes('role="alert"')],
 ["registration uses single column on wide phones", read("client/src/registration/ProfileRegistrationFlow.module.scss").includes("grid-template-columns: minmax(0, 1fr)")],
 ["registration inline errors are announced", read("client/src/registration/ProfileRegistrationFlow.tsx").includes('role="alert">{error}')],
 ["onboarding keeps step scroll in one reachable surface", read("client/src/onboarding/OnboardingLayout.tsx").includes("scrollRef.current.scrollTop = 0")],
 ["onboarding small viewport header supports wrapping", read("client/src/onboarding/OnboardingLayout.module.scss").includes(".headerCenter { flex: 1 1 100%")],
 ["onboarding forms have iOS 16px inputs", read("client/src/onboarding/OnboardingLayout.module.scss").includes(".content :is(input, select, textarea) { font-size: 16px; }")],
 ["date cells and month controls are larger for touch", read("client/src/onboarding/DatesStep.module.scss").includes(".dateCell { min-height: 44px")],
 ["budget currency choices support touch", read("client/src/onboarding/BudgetStep.module.scss").includes(".currencyOption { min-height: 44px")],
 ["email invite dialog traps top overlay focus", read("client/src/onboarding/InviteFriendsStep.tsx").includes("useAccessibleOverlay({")],
 ["email invite dialog has safe-area height and 44px close", read("client/src/onboarding/InviteFriendsStep.module.scss").includes("max-height: calc(100dvh") && read("client/src/onboarding/InviteFriendsStep.module.scss").includes(".modalClose { width: 44px; height: 44px; }")],
 ["guest planner exposes current step and scrolls on transition", read("client/src/components/guest-planner/GuestPlannerClient.tsx").includes('aria-current={step === value ? "step"') && read("client/src/components/guest-planner/GuestPlannerClient.tsx").includes("stepperRef.current?.scrollIntoView")],
 ["guest planner stepper is 2 columns on phones", read("client/src/components/guest-planner/GuestPlannerClient.module.scss").includes("grid-template-columns: repeat(2, minmax(0, 1fr));")],
 ["guest planner fields prevent mobile Safari zoom", read("client/src/components/guest-planner/GuestPlannerClient.module.scss").includes(".field input, .field select, .catalogSearch input, .catalogCity select")],
 ["guest import summary is phone friendly", read("client/src/components/guest-planner/GuestPlannerImportClient.module.scss").includes("grid-template-columns: minmax(0, 1fr);")],
 ["shared overlay preserves autofocused dialog input", read("client/src/hooks/useAccessibleOverlay.ts").includes("!element.contains(document.activeElement)")],
];
let failures=0; for (const [name, ok] of checks) { console.log((ok?"PASS ":"FAIL ")+name); if (!ok) failures++; }
if (failures) process.exit(1);
console.log("Block 2 responsive foundation: "+checks.length+" static checks passed");
