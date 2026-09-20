# WEBPAY official payment marks

The public site uses payment marks hosted by WEBPAY itself on `webpay.by`.

## Generic payment-scheme strip

`https://webpay.by/upload/landing/d1d/2smu15npboprc4fv7qapf6sjkiro3zvd/line_color_site_footer_1x.png`

Contains Visa, Visa Secure, Mastercard SecureCode, Белкарт, Белкарт ИнтернетПароль, ЕРИП, Apple Pay and PCI DSS marks.

## Acquiring profiles

MTBank:
`https://webpay.by/upload/landing/a88/l6rgz6m2bd9nki91l1zw61x6gv5y9n35/mtbank_icon_400_1_1x.png`

Sber Bank:
`https://webpay.by/upload/landing/073/0xdl0dv0vrv98481viedb692n8cvz28a/sber_1x.png`

ERIP:
`https://webpay.by/upload/landing/fb9/2ym7k3dc7ro44r3e5vjqjqgbl05ze904/erip_1x.png`

## Profile switch

Next.js public app:

```env
NEXT_PUBLIC_WEBPAY_LOGO_PROFILE=other
```

Standalone Vite landing:

```env
VITE_WEBPAY_LOGO_PROFILE=other
```

Allowed values: `other`, `mtbank`, `sber`, `erip`.

This keeps the bank-specific display configurable without replacing source files.
