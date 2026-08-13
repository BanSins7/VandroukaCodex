# Targeted trip workspace repair

## Scope

- Restore Alesya route mutations through the existing validated action executor; exact place requests mutate the route, ambiguous actions ask one clarifying question, and ordinary questions use the general contextual model path.
- Remove participant-departure UI/data from the route page.
- Keep the current route-card visual language while turning the overflow menu into clear, icon-led action rows.
- Make empty calendar days open the existing event composer with a real button.
- Treat unavailable public-transport geometry as a semantic dotted connector, retry only road/walk failures, and avoid sequential route-provider waterfalls.
- Let the dedicated Alesya conversation fill the complete trip content area.
- Maintain key/placeholder parity across RU, BE, EN, and ZH and localize generated service placeholders.

## Verification

Use only focused checks: client type-check, i18n check, existing focused Alesya policy script, and manual browser checks of Alesya, route, and calendar. Do not run QA suites.

## Follow-up polish approved on 2026-08-13

- Keep catalog/RAG as the first place source. When an explicitly named Belarus place is absent, use the existing server geocoder and accept only its Belarus-validated coordinates.
- Carry the last ten guide messages into the contextual request so short confirmations resolve against the preceding question.
- Never expose action executor/provider errors or repeat Alesya’s introduction on ordinary replies.
- Add only a compact “personal guide” heading; keep the rest of the dedicated page as a full-height chat.
- Make the Locations header and Budget preview cards responsive without changing their data contracts.
- Repair only the two catalog provenance columns missing from the current local legacy schema via one append-only idempotent migration.
