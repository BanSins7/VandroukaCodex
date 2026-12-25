# Alesya

## Product contract

Alesya is a Belarus travel information guide, not a universal assistant and not a platform-control agent. Keep both customer-approved surfaces: group chat and the dedicated trip section. They must use the same scope and answer pipeline.

Canonical request flow:

1. Load the freshest persisted trip route, actual calendar/activity schedule, and the current user's city when a live location is available; unknown current city must remain unknown.
2. Pass #1 uses the LLM only as a semantic request analyzer over the full user message, recent dialogue, and trip context. It may return multiple intents/entities/references and a semantic RAG query. Keyword/regex hints must never decide the final category.
3. Retrieve canonical catalog/RAG grounding from the semantic query. Web search is allowed only as a last fallback when internal grounding is weak or missing; web results may enrich facts but cannot create new canonical POI recommendations. Alesya's strict runtime does not call live hotel/restaurant/cafe/fuel/pharmacy services or live transport-provider search.
4. Pass #2 receives the original message, analyzer JSON, recent dialogue, fresh trip context, and retrieved facts, then produces the natural-language answer.
5. Ask a clarification only when the full context still leaves two or more materially different interpretations. Never ask the user to choose a category merely because a message contains multiple intents.

Critical invariants:

- Scope is travel in Belarus: current route, sights, local recommendations, transport/logistics, and typical tourist questions. A foreign city is allowed only as departure/return/transit context for a Belarus trip. Off-topic/general-knowledge requests receive a short scope refusal.
- Alesya is informational only. It must not add/remove/reorder route points, change dates, budget, transport, calendar, participants, tasks, profile, payments, or any other persisted platform state. Do not emit, parse, validate, or execute Alesya `ACTION` blocks on the strict group/dedicated-guide path.
- Every substantive answer uses the current persisted route and full schedule when available; do not infer `currentCity` from departure, destination, or first route stop.
- Resolve pronouns and follow-ups (for example `он`, `там`, `после него`, `завтра`, `во второй день`) from recent dialogue + trip route + schedule before asking a clarification.
- Canonical BELTRIP catalog/RAG is the source of tourist POI recommendations. Web is a fact-enrichment fallback only. Never invent prices, hours, schedules, availability, coordinates, or places.
- Group-chat Alesya replies persist server-side and broadcast. Dedicated trip-guide replies use the same semantic/scope logic but are not required by the base TZ to persist as group-chat history.
- OpenRouter remains the only model API. Chat/classification use the configured exact model/provider policy; provider failure must not mutate data.
- `INTERNAL_AI_USER_ID` must remain a valid UUID for persisted group-chat Alesya messages.

Read `docs/ALESYA_GUARDRAILS.md` before touching any related file.

## Ownership

Owns the strict-TZ Alesya informational-guide flow: two-pass semantic request analysis, shared group-chat/dedicated-guide scope, fresh trip route + calendar + current-city context, canonical RAG/catalog grounding, last-resort web fallback, and persisted group-chat replies. Alesya does not mutate trip/platform state and does not use hotel/restaurant/cafe/fuel/pharmacy live-service widgets. Full contract lives in `docs/ALESYA_GUARDRAILS.md`; changes there require same-commit documentation update.
