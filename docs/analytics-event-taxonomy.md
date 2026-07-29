# Analytics event taxonomy

All events use `object_action`. Properties must be typed in `client/src/analytics/events.ts`; passwords, tokens, email, names, messages, form values, URLs with sensitive query parameters, payment data, and API responses are forbidden.

| Event | Trigger / owner | Required properties | Funnel / status |
| --- | --- | --- | --- |
| `landing_page_viewed` | consented route `/`; client | locale | signup funnel; implemented |
| `pricing_viewed` | consented tariffs/pricing route; client | locale | subscription intent; implemented |
| `signup_completed` | successful email registration; client | method | signup funnel; implemented |
| `login_completed` | successful email/Google login; client | method | auth health; implemented |
| `logout_completed` | logout starts; client | none | auth hygiene; implemented |
| `password_reset_requested` / `password_reset_completed` | corresponding confirmed backend/client flow | none | auth; reserved until wired |
| `onboarding_started` | type selected; client | entry_point | signup funnel; implemented |
| `onboarding_step_viewed` / `onboarding_step_completed` | wizard transition; client | step, step_number, total_steps; completion adds duration_seconds | onboarding funnel; implemented |
| `onboarding_completed` | persisted completion opens workspace; client | route_stop_count, trip_type | signup funnel; implemented |
| `trip_created` | successful `POST /trips`; Express | source | activation event; implemented server-side |
| `trip_invite_accepted` | successful join; Express | none | referral; implemented server-side |
| `trip_workspace_opened`, `booking_provider_opened` | real feature actions | defined typed properties | reserved until the specific owner wires them |

Activation is `trip_created`: it is the first persisted travel plan, not an arbitrary click. Retention uses repeated `trip_created` or a later approved recurring completed-workspace event; evaluate D1/D7/D30 and weekly cohorts after enough data exists. First/last touch attribution is PostHog's consented UTM/referrer capture. Sensitive URL query parameters are stripped before custom tracking; do not attach free-form query strings.

Create funnels in PostHog UI from: `landing_page_viewed → signup_completed → onboarding_completed → trip_created`; and `pricing_viewed → subscription_checkout_started → subscription_started` only when a real acquiring integration exists. The latter events are intentionally not emitted today.
