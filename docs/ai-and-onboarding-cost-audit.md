# AI and onboarding cost audit

Code audit date: 2026-07-29. “Model call” below means an OpenRouter request.
Tavily, Yandex, map tiles, routing, geocoding, and Overpass are listed
separately because they do not consume LLM tokens but can have a provider
quota or bill.

## Runtime model calls

| User surface / trigger | Entry point | Model work that can happen |
| --- | --- | --- |
| Legacy trip chat, every sent message | `ChatScreen` -> `/api/ai/classify` | Scope/classification completion unless a deterministic guard recognizes the request. |
| Legacy trip chat, first sent message | `ChatScreen` -> `/api/ai/trip-meta` | One completion for a trip name and description. It runs asynchronously in addition to the main answer. |
| Legacy trip chat, ordinary answer | `/api/ai/chat` | Up to one scope completion, one query embedding for RAG, optional web/validator work, then one streamed chat completion. |
| Legacy trip chat, route answer | `/api/ai/route` | One query embedding for RAG, optional web/validator work, then one route-selection completion. |
| Dashboard Alesya | `DashboardAlesyaWidget` -> `/api/ai/chat` | Up to one scope completion, RAG embedding/web work, then one chat completion. |
| Onboarding floating Alesya widget | `OnboardingAlesyaWidget` -> `/api/ai/onboarding` | Up to one scope completion, RAG embedding/web work, then one chat completion. No request is made merely by opening the widget. |
| Onboarding step 7 initial route | `RoutePlanningStep` -> `/api/ai/onboarding-route` with `action=suggest` | No chat completion and no embedding. The misleading `/api/ai` route name hides a deterministic PostgreSQL catalog query and geographic ordering. |
| Onboarding step 7 Alesya command field | `/api/ai/onboarding-route` with `action=command` | One route completion when deterministic catalog handling cannot finish the command. Catalog retrieval itself does not call a model. |
| Group chat `@Алеся` and Alesya widget actions | `alesyaChatReply` -> `/api/ai/alesya-scope`, possibly `/api/ai/alesya-intent`, then `/api/ai/group-chat` | The client pre-check can spend one scope completion; unknown intent can spend one intent completion; `/group-chat` can classify scope again, run RAG, and spend one answer completion. Regex/deterministic cases skip some calls. |
| Trip-section Alesya | `fetchTripSectionAlesyaReply` | Client scope completion can be followed by the same internal `/group-chat` scope + RAG + answer pipeline. |
| Route widget attached to a group answer | `attachRouteWidgetIfReady` -> `/api/ai/route` | A route request can add another RAG query embedding and another route completion after the textual group-chat answer was already generated. |
| Alesya route rebuild action | `alesyaActions` -> `/api/ai/route` | One RAG query embedding plus one route completion, with optional web/validator work. |

Worst case for one ambiguous group route message is therefore multiple calls,
not one: client scope, intent, server scope, textual answer, and route selection
(up to five chat completions), plus two RAG query embeddings. If both RAG
passes trigger Tavily enrichment, each can also invoke the server-side POI
validator.

## Hidden RAG and maintenance model calls

| Trigger | Code | Cost behavior |
| --- | --- | --- |
| Any `/api/rag/context` retrieval while embeddings are configured | `server/src/rag/search.ts` | `searchVector()` embeds the user query once, even though full-text search also runs. |
| Fresh web snippets cached after a RAG answer | `retriever.ts` -> `cacheWebChunk()` | Each new/changed cached snippet can create one embedding asynchronously after the user-facing response path. Up to eight snippets are retained per retrieval. |
| Tavily-backed RAG web result | `retriever.ts` -> `enrichCatalogFromSnippets()` | One validator completion can run to extract and verify Belarus POIs before geocoding/catalog insertion. This is separate from the answer model. Free Wikipedia/Wikivoyage/DuckDuckGo fallback snippets do not by themselves enable the validator. |
| Start of the background worker | `server/src/background/tasks.ts` -> `indexKnowledgeBase()` | Every new or changed catalog/guide chunk gets an embedding. Unchanged chunks are hash-skipped. |
| Admin catalog save or explicit retry | admin RAG route -> `/api/rag/reindex` | Same indexer behavior: one embedding per changed chunk. |
| Manual localization generation | `client/scripts/translate-dictionary-gaps.mjs` | Direct OpenRouter completions when an operator runs the script; not a user-runtime call. |
| AI/provider and Alesya QA against a configured environment | provider/QA scripts | Can consume real provider quota when the test target/key is live; unit tests that mock `fetch` do not. |

## Non-LLM providers and onboarding

| Onboarding action | Source | Model tokens | Other quota/cost risk |
| --- | --- | --- | --- |
| Type or geolocate departure | Nominatim search/reverse geocoding | None | Public geocoding usage policy/rate limit. |
| Enter step 7 | PostgreSQL `location_catalog` through `/api/rag/route-places` | None | Internal API/database only. |
| Display map | CARTO raster tiles | None | Tile-provider traffic/quota. |
| Draw route legs | public OSRM routing | None | Routing traffic/rate limit. Before the 2026-07-29 fix, unfinished geometry could restart on unrelated parent renders. |
| Click “Подобрать, где поесть” | `location_catalog`, category `food`, sorted by distance | None | Internal API/database only. Price is shown only when stored in the catalog. |
| Click “Подобрать, где переночевать” | Same-origin `/api/places/lodging` proxy to OpenStreetMap Overpass (`maps.mail.ru` mirror, then `overpass-api.de`) | None | Public Overpass traffic/rate limit. OSM does not provide a booking price here. |
| Alesya live hotel/food/fuel/pharmacy/transport widgets | `/api/ai/live-services` -> Tavily, then Wikipedia/Wikivoyage/DuckDuckGo fallback | None | Despite the `/api/ai` name this route does not call a model. It can issue up to three live-search batches, one per first/middle/last route anchor, and can consume Tavily quota. |
| Open/select transport step | `/api/transport/yandex/route` for eligible train/bus/mixed segments | None | Yandex Rasp API quota/billing depending on the active plan. It runs automatically when dates and eligible segments exist. |
| Save/finish onboarding | Vandrouka trip, route, budget, calendar APIs | None | Internal API/database. New onboarding states persist only explicitly selected food/lodging; legacy drafts may still resolve old service data for compatibility. |

## Known duplicate-spend points

1. Group/trip-section flows pre-classify scope on the client and classify it
   again inside `/api/ai/group-chat`.
2. Unknown group intent adds `/api/ai/alesya-intent` between those checks.
3. A route request generates a textual group-chat answer and then calls the
   route model again to build the route card.
4. First-message legacy chat generates trip metadata in parallel with the
   main classify/answer or classify/route flow.
5. RAG performs a paid query embedding even when full-text search already has
   strong hits; web cache writes can spend more embeddings after the answer.

These are the primary optimization targets if the product goal is to reduce
token spend without removing visible features.
