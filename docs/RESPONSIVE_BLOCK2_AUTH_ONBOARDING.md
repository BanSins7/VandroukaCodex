# Responsive block 2 — Auth, registration, onboarding and guest-first flow
Date: 2026-10-12
Source: BanSins7/VandroukaCodex, `feature/mobile-tablet-public-20261012`.
Base commit: `7806ed68`.

## Scope completed (source-level)
- Email/password sign-in, passwordless code, reset and verification screens: mobile form container scroll, 16px field typography, form errors announced and touch targets refined.
- Registration: profile identity, privacy preferences, existing-session gate, verification state, long localized labels; single-column layout through 767px.
- Onboarding: responsive multi-action header, progress track, scroll-to-top on steps, virtual-keyboard focus handling, safe-area spacings. Dates, budget, trip type, departure, invitation controls, summary received targeted sizing.
- Invitation email modal: shared topmost dialog semantics (Escape, focus containment, scroll locking), safe-area scrolling and 44px close target.
- Public guest planner: two-column stepper on phones, announce current step, scroll to stepper after progression, larger category chips and 16px form inputs; responsive import summary.
- No trip route/map implementations, backend, payment or DB migrations modified.

## Automated QA
Static gate `node qa/verify-auth-onboarding-responsive.mjs` is added to `qa/run-production-static.mjs`.
Playwright `qa/e2e/auth-onboarding-responsive.spec.mjs` covers 320,360,390,600,768,820,1024; Russian form interaction; locale ru/en/be/zh; guest stepper computed geometry. Authenticated onboarding needs disposable QA creds.

## Commands to run in local/CI
```bash
node qa/verify-auth-onboarding-responsive.mjs
cd client && npm ci && npm run type-check && npm run build
cd .. && npx playwright test qa/e2e/auth-onboarding-responsive.spec.mjs
```

## Manual acceptance still required
Real iPhone Safari, Chrome Android, iPad Safari; virtual keyboard/resizing in portrait+landscape; OTP autofill; password manager; custom email-invite modal; 7-column date calendar touch and pointer gestures; guest planner route selection and import without losing data; test slow network, errors, 4 locales and both themes. These runtime checks were not performed in this connector session.

## Known scope boundary
The route planning map, places map and already reviewed route blocks are owned by a parallel wave and intentionally untouched. First-visit auth flow preserves its existing server contract and state/persistence behavior.
