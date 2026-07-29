# Directus permissions

Create users only for internal staff. Directus v12 policies are deny-by-default; attach one policy per role and export a schema snapshot after every approved change.

| Role | Collections and fields | Limits |
| --- | --- | --- |
| Administrator | All Directus system data and approved collections | Two trusted operators only; MFA/SSO or access proxy required |
| Content Manager | `news_articles` and `location_catalog`; no raw media/system collections | No delete for catalog, no auth/payment/private user data |
| Support Manager | No application-user collection initially. `cms_safe.support_users` remains a database-only safe view until an audited wrapper with a deterministic primary key is approved. | No direct `users`, tokens, password hash, billing JSON, support-ticket JSON, or financial mutations |
| Analyst | Read-only `news_articles`, `location_catalog`, approved aggregate dashboards | No email, user profile, message, or item mutation |
| Developer | Directus metadata/logs necessary for deployment; no application PII by default | No implicit Administrator access |
| Public | None | All CRUDS denied |

Field restrictions are mandatory, not merely hidden UI fields. Deny `password_hash`, reset/verification values, OAuth identifiers, refresh tokens, security/billing/support JSON, IP/device data, deleted data, messages, notes, contact/form JSON, booking details, and Directus tokens. Directus revisions/activity remain administrator-only.

Before production, create Roles/Policies in a staging instance, run `directus schema snapshot`, commit the reviewed snapshot in a follow-up that includes its generated IDs, and apply it with `directus schema apply --yes` only to the matching staging/production backup point. No Flow may execute payments, authorization, subscriptions, deletion, or irreversible work.
