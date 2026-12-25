# Alesya Architecture and Guardrails

This file is the active contract for the BELTRIP AI guide. Historical action/live-service behavior may still exist in compatibility modules, but it is not part of the strict user-facing Alesya runtime unless this document is explicitly changed.

## Product Role

Alesya is an informational travel AI guide for Belarus. The technical specification describes her as answering questions about the current route, sights, and logistics using the current group route, and requires each model request to include the current route, activity schedule, and city where the user is located.

Alesya is not:

- a universal general-knowledge assistant;
- a platform-control agent;
- a booking or purchase agent;
- a route/calendar/budget mutation engine.

Keep both customer-approved UI surfaces:

- group chat (`group-chat`);
- dedicated trip guide (`trip-section`).

They must use the same travel scope and the same semantic/answer pipeline. `trip-section` is only an internal surface identifier; it must not grant broader general-question behavior.

## Scope

Allowed:

- current Belarus trip and route;
- Belarus tourist sights and stable catalog facts;
- local recommendations;
- transport/logistics between route points;
- typical tourist questions connected to travel in Belarus;
- foreign origin/return/transit only when it is context for a Belarus trip.

Out of scope:

- unrelated general knowledge such as science, programming, politics, finance, etc.;
- tourism whose destination is wholly outside Belarus.

For out-of-scope requests, give one short refusal and offer help with travel in Belarus.

## Two-Pass Semantic Pipeline

The strict Alesya path uses two model calls.

### Pass 1 — semantic request analyzer

Input:

- the complete current user message;
- recent dialogue (target: latest 10 user messages + latest 10 Alesya messages, chronological);
- freshest persisted trip route;
- actual calendar/activity schedule;
- `currentCity` when it can be resolved from the user's shared live location.

The analyzer returns internal JSON containing at least:

- scope;
- primary intent;
- zero or more secondary intents;
- resolved question;
- named entities;
- resolved references/pronouns;
- semantic `retrievalQuery`;
- whether RAG is needed;
- whether a clarification is genuinely necessary;
- whether the user requested a mutation (informational flag only).

Rules:

- analyze the whole message, never the first matching keyword;
- multiple intents in one message are normal;
- resolve `он`, `там`, `туда`, `после него`, `эта точка`, relative days, etc. from dialogue + trip context;
- do not ask the user to choose a category;
- clarification is allowed only when full context still leaves materially different interpretations.

Regex/keyword detection may be used only as a failure fallback/hint, never as the authoritative classifier on the normal path.

### Annual events and live CMS publication

The baseline of 179 annually recurring Belarus events is a source of historic edition facts, not automatic confirmation of future dates. For event-related questions, both Next AI routes fetch current verified public CMS publications on each request and merge them with the 179 baseline events by stable source identity before retrieval. Draft/unverified CMS rows and non-public fields are excluded. If CMS/DB is unavailable, retain the baseline, do not claim a fresh publication check succeeded. Do not send event identities to the POI route mutation mechanism as arbitrary catalog IDs. Express location RAG continues to operate independently. Legacy client-supplied conversation history must never provide system/developer roles and is strictly bounded before forwarding to a model.

### Retrieval

Use the semantic `retrievalQuery`, not a single extracted keyword.

Priority:

1. freshest persisted trip context;
2. canonical BELTRIP catalog/RAG;
3. web search only when internal grounding is weak/missing or a genuinely current fact is needed.

Web search is a last fallback. It may enrich facts about known subjects, but it must not manufacture a new canonical POI recommendation. Tourist recommendations remain catalog-grounded.

The strict Alesya runtime must not invoke live hotel/restaurant/cafe/fuel/pharmacy service widgets. It also disables live transport-provider enrichment on the Alesya RAG request; persisted route legs and RAG knowledge remain available for logistics questions. Platform-level live-service APIs may remain for non-Alesya features.

### Pass 2 — answer generation

Input:

- original user message;
- analyzer JSON;
- recent dialogue;
- freshest trip context;
- RAG/catalog facts;
- web fallback facts when web was actually needed.

The second pass answers naturally and directly. It must cover every material part of a multi-intent question and must not expose internal JSON, RAG terminology, table names, or routing categories.

## Required Trip Context

Before each strict Alesya request, load current server data rather than trusting stale client state.

Required context:

- current persisted route;
- actual activity calendar/schedule including date/time/title where available;
- participant-specific arrival/return transport plans when they exist, including the requesting user's identity/membership so first-person references such as “мой поезд” resolve to the correct plan;
- current city of the requesting user when live location is shared.

Participant arrival/return plans and the shared Belarus itinerary are different concepts and must never be merged. Locally calculated participant/route ETA is approximate and is not evidence of a real train/bus timetable. `currentCity` must not be inferred from departure, destination, or the first route point. If reverse geocoding cannot resolve it, it remains `null`/unknown.

## No Mutations

The strict group-chat/dedicated-guide path must never mutate platform state.

Forbidden Alesya effects include:

- add/remove/reorder route points;
- rebuild route;
- change dates;
- change trip budget;
- change transport preference or route-leg mode;
- create/update/delete calendar events;
- change members, tasks, profile, notifications, payment/subscription data;
- booking/reservation/purchase claims.

Do not emit, parse, validate, or execute `ACTION` blocks on this path. If a user asks Alesya to change data, she may explain that she is an informational guide and provide useful travel advice, but must never say that the change was completed.

Legacy action/live-service modules can remain temporarily for compatibility while unreachable from the strict Alesya entrypoints; deleting them requires a separate dependency audit because ZIP patches cannot delete files safely on the user's worktree.

## RAG and Truthfulness

- Canonical catalog records are the source of stable POI recommendations.
- Web results are fallback enrichment, not a second catalog.
- Never invent prices, opening hours, transport schedules, availability, coordinates, or confirmed bookings.
- If confirmed information is unavailable after permitted retrieval, state that the information is insufficient; do not invent a category clarification.
- Internal source/retrieval implementation details stay hidden from user-facing responses.

## Conversation and Persistence

Group-chat replies must persist through the normal server chat path and broadcast to the group. Failure to persist must remain visible to the sender rather than pretending success.

Recent dialogue should preserve the latest 10 user turns and 10 Alesya turns when available. The dedicated guide may hold its local conversation separately, but it must send enough recent dialogue for reference resolution and use the same strict semantic pipeline.

## Provider Rules

OpenRouter is the supported model API. Provider failure produces a localized non-mutating fallback. It must never trigger a hidden route/action fallback.

`INTERNAL_AI_USER_ID` must be a valid UUID for persisted Alesya group-chat messages.

## Acceptance Checks for This Contract

Minimum static/runtime checks before release:

1. Multi-intent: `Мы завтра сначала Несвиж, потом Мир. Что посмотреть по дороге и сколько ехать?` answers both parts without asking for a category.
2. Reference resolution: after discussing Mir Castle, `А он далеко от нашей следующей точки?` resolves the referent when context is sufficient.
3. Off-topic: `Почему небо голубое?` receives the Belarus-travel scope refusal on both surfaces.
4. Mutation request: `Добавь Мирский замок` does not change trip state and does not return an action payload.
5. Calendar context: a question about today's/next activity can use actual stored date/time.
6. Current city: when live location is shared, the resolved city enters context; otherwise it remains unknown rather than copying departure.
7. RAG-first: strong catalog/RAG grounding suppresses web; weak fact grounding may use web fallback.
8. Strict Alesya RAG requests do not invoke live transport provider or live-service hotel/restaurant/cafe/fuel/pharmacy widgets.

## Final grounding hardening (2026-08-16)
- The current user message determines reply language before UI locale fallback.
- Semantic analysis marks time-sensitive questions (`freshnessRequired`) so web retrieval is forced for current visa/border/flight/schedule/price/opening-hours/weather facts.
- Mutation-like requests are reconciled against current trip state; if the requested date/budget already matches, Alesya says so instead of sending the user to settings.
- User-created route/calendar titles are not evidence of city, address, POI type, or identity. Geography must come from explicit persisted facts.
- New named POI recommendations must be grounded in confirmed BELTRIP material or already be present in the trip.
- Alesya must never tell the user that something is "not in the catalog/database". If confirmation is unavailable, use neutral wording without exposing internal coverage.
- When the user asks to simplify/unload an itinerary, do not add unrelated new POIs.
- Do not append a follow-up question to every answer; ask only when genuinely necessary.
