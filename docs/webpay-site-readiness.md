# BELTRIP — WebPay site readiness

This checklist mirrors the merchant-site requirements supplied by WebPay/bank review and separates work that is already implemented from data that must be supplied by the merchant.

## Implemented in the site

- Public `/payment-info` page with payment methods, payment security, order flow, digital-service delivery, refund request flow, payment confirmation and seller requisites.
- Public `/tariffs` page is the source of exact BYN prices. Browser input never controls the stored checkout amount.
- Public `/contacts` page and the public/landing footers expose seller/contact details.
- WebPay logo is visible with the payment-information link on the landing footer and public footer.
- Payment-information page contains a clearly labelled sample BELTRIP electronic payment confirmation.
- Payment confirmation from a browser return URL is never treated as proof of payment; provider verification remains mandatory.
- Real WebPay checkout stays disabled while credentials/official adapter are missing, so the public UI cannot produce a broken/fake payment.
- Annual billing is preserved in server code but is not purchasable while `BILLING_ANNUAL_ENABLED=false`.

## Temporary merchant details currently configured

- Service provider: `Самозанятый Гюрханель Ю.А.`
- UNP: `KB1657786`
- Phone: `+375 29 1273222`
- Email: `beltripplanner@gmail.com`

## Merchant data still required before review/go-live

Fill these in Payload CMS → Site settings before final WebPay review:

- postal/legal address including `Республика Беларусь`;
- business hours;
- registration authority/date/registration or certificate number, if applicable to this merchant status;
- trade-register details only if legally applicable to the activity;
- licence number/validity only if the activity is licensed;
- final approved refund wording if the merchant/bank requires a fixed numeric deadline;
- the final sample fiscal/payment document if WebPay/bank requires a provider-issued specimen rather than the BELTRIP electronic confirmation.

## External/non-code requirements

- RUP BelGIE registration;
- hosting/server location in the Republic of Belarus;
- domain administrator matching the merchant that signs the acquiring/ERIP agreement;
- all payment-related pages on the same production domain;
- final bank/ERIP/card-scheme logo pack provided for the actual acquiring configuration;
- final broken-link review on the production domain.

## Server switches

```env
BILLING_PROVIDER=webpay
BILLING_ANNUAL_ENABLED=false
WEBPAY_ADAPTER_ENABLED=false
WEBPAY_SHOP_ID=
WEBPAY_SECRET=
WEBPAY_CHECKOUT_URL=
```

`WEBPAY_ADAPTER_ENABLED` must remain `false` until the official WebPay request/signature/callback contract is implemented and tested. Credentials alone must not enable a fake checkout.

To restore annual billing later, configure final annual BYN prices and set:

```env
BILLING_ANNUAL_ENABLED=true
```

The client reads this flag from the billing provider state; no UI code rollback is required.

## Official payment marks

The public UI is prepared for the four logo profiles referenced by WEBPAY's own website-requirements checklist:

- `other` — generic acquiring profile;
- `mtbank` — MTBank acquiring;
- `sber` — Sber Bank acquiring;
- `erip` — ERIP-only.

Select the confirmed profile through `NEXT_PUBLIC_WEBPAY_LOGO_PROFILE` (and `VITE_WEBPAY_LOGO_PROFILE` for the standalone landing). The rendered payment-scheme/bank marks use assets hosted by WEBPAY on `webpay.by`. No JSX/file replacement is needed after WEBPAY confirms the acquiring bank.
