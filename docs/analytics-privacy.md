# Analytics privacy and consent

Analytics is opt-in through the pre-existing `vandrouka.cookie-consent` banner. `accepted` starts PostHog; `declined` resets the SDK and stops replay. There is no second banner. Users can opt out by changing the same stored consent value to `declined` until a product settings control is added.

Allowed properties: stable internal user id, locale, onboarding state, signup date, plan/subscription state only after an authoritative backend source exists, app version, step number, non-sensitive feature/provider category, and UTM/referrer metadata after consent.

Forbidden: email, name, passwords/hashes, access/refresh/reset/OAuth tokens, verification codes, payment or billing detail, full addresses, raw messages, notes, attachments, provider responses, profile/contact JSON, IP/device fingerprint values, and arbitrary form inputs. The client sanitizer removes values with sensitive keys and removes sensitive URL query keys; it is defense in depth, not permission to add PII.

Session replay is disabled by default. If enabled after approval, retain `mask_all_text`, `mask_all_element_attributes`, all-input masking, no canvas, no console/network recording, and route exclusions for Directus/Payload admin, authentication callback, password reset, payment provider, API-key, private-message and user-content views. Test replay in staging with a test account before production.
