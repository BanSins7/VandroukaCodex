# Billing and WebPay

## Contract

Billing is server-authoritative. `billing_payments` / `billing_subscriptions` created by migration `048_billing_webpay_foundation.sql` are the only payment entitlement source; profile JSON, Zustand/localStorage, trip budgets, redirect URLs, and browser-submitted amounts must never grant paid access. Plans are priced in BYN by server env and stored in minor units. Missing final prices are explicit development placeholders and production checkout stays blocked.

Trip billing has two organizer-selected modes: `organizer` means one verified organizer payment creates a trip subscription covering every accepted participant for the active period; `individual` means each participant needs their own active user subscription. Invite acceptance never requires payment for base trip access: an authenticated accepted member on `FREE` opens the normal trip workspace and is governed by FREE limits. `paymentRequired` must not be used as a workspace-entry gate. Individual subscriptions and organizer-paid trip subscriptions only upgrade effective entitlement for paid features. Premium endpoints themselves remain server-gated by effective tier/capability.

Provider contract: local `mock` exists only outside production and exercises the real BELTRIP payment/subscription state machine. Real WebPay payload/signature/callback behavior must not be guessed before current merchant documentation/credentials arrive. Cards + ERIP are supported product methods. A success/return URL is never proof of payment; only an authenticated, idempotent provider result may activate entitlement.

Billing tester privileges are server-side and audited. `BILLING_TESTER_EMAILS` is the preferred owner/tester allowlist. A tester may grant/revoke only their own user subscription or a trip they own. Hidden tester UI/secret claim is not an authorization boundary; server checks are mandatory. Mock payment resolution remains limited to the payment owner. Never add a client-only premium flag, shared secret in browser code, or unaudited production backdoor.

Production real-money blockers: final BYN prices, current WebPay merchant/sandbox credentials + official contract, company legal requisites, approved refund rules, receipt/fiscal-document ownership/sample, and HTTPS callback/return URLs. See `docs/billing-webpay.md`.

Primary files: `server/src/billing/*`, migration `048`, `client/src/components/BillingDashboard.tsx`, `client/src/store/subscriptionStore.ts`, `client/src/types/billing.ts`, `/payment-info`, and billing QA.
