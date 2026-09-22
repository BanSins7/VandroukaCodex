# BELTRIP billing / WebPay contract

This document defines the billing behavior introduced by migration `048_billing_webpay_foundation.sql`.

## Product model

BELTRIP has three tiers:

- `FREE`: up to 5 route points, budget calculation, PDF export, basic map. Alesya and paid group chat are not available. Free onboarding route suggestions are catalog-only and do not call the LLM.
- `PAID`: unlimited route points, organizer/group functionality, group chat with Alesya, notifications/history features represented by the tariff UI, plus FREE features.
- `ESCORT`: PAID features plus the customer-facing accompaniment/support package represented by the tariff UI.

The server is the source of truth for paid entitlement. Browser/localStorage profile state must never grant a paid tier.

For a trip, the organizer chooses one of two billing modes:

1. `organizer`: one successful organizer payment creates a trip subscription. Every accepted participant in that trip is covered by the trip subscription for its active period.
2. `individual`: every participant may use the base trip workspace on `FREE`; each participant uses their own active user subscription only to unlock paid features.

Every accepted member, including a `FREE` member, can enter and use the base trip workspace. Premium endpoints such as group chat/Alesya remain server-gated until the effective entitlement is paid. Organizer billing upgrades all accepted members while the trip subscription is active; it is not a prerequisite for opening the trip.

## Money and plans

All checkout amounts are calculated on the server from these env variables:

```env
BILLING_PAID_MONTHLY_BYN=
BILLING_PAID_ANNUAL_BYN=
BILLING_ESCORT_MONTHLY_BYN=
BILLING_ESCORT_ANNUAL_BYN=
```

If they are absent, local development uses explicit placeholder values (13/33 BYN monthly and 10x for annual) and returns `placeholderPrice=true`. Production checkout must remain blocked until final BYN prices are configured.

The checkout request intentionally contains no trusted `amount` or `currency` field. The server resolves the selected tier/period to its own plan and stores the exact amount in minor units (`amount_minor`) with currency `BYN`.

## Database ownership

Migration `048` adds:

- `trips.billing_mode`
- `billing_payments`
- `billing_subscriptions`
- `billing_payment_events`
- `billing_tester_privileges`
- `billing_audit_log`

Payment state is separate from trip budget/estimates. A trip budget row is never evidence that money was paid.

`billing_payments` uses the lifecycle:

`pending -> processing -> paid | failed | cancelled`, with `refunded` reserved for the real-provider refund flow.

A user/trip has at most one active subscription row. Successful payment activation is serialized per subject and a repeated successful provider event must not extend the subscription twice.

## Provider modes

### Local mock

```env
BILLING_PROVIDER=mock
```

The mock provider is available only outside production. It creates a real BELTRIP `billing_payments` row, then the local simulator can resolve it as `paid`, `failed`, or `cancelled`. Successful resolution goes through the same subscription activation path used by a future provider callback.

The mock simulator is deliberately impossible to enable when `APP_ENV=production` or `NODE_ENV=production`.

### WebPay

```env
BILLING_PROVIDER=webpay
BILLING_ANNUAL_ENABLED=false
WEBPAY_ADAPTER_ENABLED=false
WEBPAY_SHOP_ID=
WEBPAY_SECRET=
WEBPAY_CHECKOUT_URL=
```

The real adapter is intentionally **not guessed**. Until BELTRIP receives the current merchant/sandbox credentials and official integration contract, `/api/billing/webpay/callback` returns `WEBPAY_ADAPTER_PENDING` and real checkout cannot start. `WEBPAY_ADAPTER_ENABLED` remains `false` so merely adding credentials cannot accidentally expose a non-functional checkout. Annual plans stay in server code while `BILLING_ANNUAL_ENABLED=false`; only monthly plans participate in real-provider readiness until annual billing is explicitly restored.

When the official contract arrives, the adapter must preserve these invariants:

- cards and ERIP are separate supported payment methods;
- the server owns amount/tier/period/order identity;
- provider signature/authenticity is verified before changing payment state;
- provider transaction/event IDs are unique and replay-safe;
- return/success URL is not proof of payment;
- only verified provider status activates access;
- raw provider payload needed for audit is stored server-side and secrets never enter browser code/logs.

## Billing tester access

Tester access is a controlled server-side privilege, not a public backdoor.

Recommended personal setup:

```env
BILLING_TESTER_EMAILS=owner@example.com
```

The allowlisted account can open the hidden tester controls (`?tester=1`) and grant/revoke a test subscription only to itself or to a trip it owns. Every grant/revoke is written to `billing_audit_log`.

Optional local secret claim:

```env
BILLING_TESTER_CLAIM_ENABLED=true
BILLING_TESTER_SECRET=<long-random-secret>
```

Secret claim is disabled by default and is impossible in production. For the owner's long-lived production/tester account, use the server-side email allowlist (or the DB privilege) and the audited grant/revoke controls. Merely being on the tester allowlist does not grant a paid tier by itself.

## Production blockers

Real money acceptance must stay disabled until all of the following are supplied/approved:

1. final tariff prices in BYN;
2. current WebPay merchant/sandbox credentials and official integration documentation;
3. legal company details/requisites for the public site;
4. final refund procedure, deadlines and conditions;
5. confirmed receipt/fiscal-document issuer and a sample confirmation document;
6. final production callback/return URLs under HTTPS.

The public `/payment-info` page intentionally describes these missing items as pre-launch placeholders and is `noindex` until they are finalized.

## Local verification

After applying migration `048`:

1. FREE user: Alesya and group chat are blocked; a 6th counted route point is rejected.
2. Individual mode: invited member accepts invite -> FREE workspace opens immediately; optional card/ERIP payment upgrades that participant -> paid chat/Alesya and other paid features become available.
3. Organizer mode: before payment all accepted members can use the FREE workspace; organizer pays once -> trip subscription -> all accepted members receive paid access without individual checkout.
4. Failed/cancelled mock payment does not grant entitlement.
5. Resolving the same already-paid mock payment again does not extend the subscription twice.
6. Changing a paid/pending organizer-paid trip back to individual is rejected.
7. Tester account can grant/revoke itself or its own organizer-paid trip; it cannot grant arbitrary other trips.
8. Client cannot influence stored amount: changing/adding an `amount` field does not affect the server-selected plan amount.

## Final local hardening before WebPay credentials

Migration `049_billing_escort_request_owner.sql` ties Escort requests to the authenticated requester. The Escort request endpoint requires an effective `ESCORT` entitlement; a plain FREE/PAID account cannot submit a paid-support request directly.

For invited group members, payment is not a wall in front of the base workspace. Accepted `FREE` members may open the trip, route, calendar, budget and other free-plan surfaces subject to normal FREE limits. Paid-only capabilities remain server-authoritative and must continue to reject FREE entitlement directly at the relevant premium endpoint (for example group chat/Alesya), so removing the checkout redirect must not unlock paid features.

The invitation UI exposes the group billing mode at the moment invitations are sent: organizer pays once for the group, or each accepted participant pays their own subscription. Public tariff annual savings are calculated from the server-provided monthly/annual BYN prices rather than a hard-coded percentage.
