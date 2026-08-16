BELTRIP / Vandrouka — Alesya strict-TZ semantic guide patch
Date: 2026-08-16

This is an incremental patch. Extract into C:\vandrouka with file replacement.
No SQL/Payload migration is required.

WHAT CHANGED
1. Alesya remains available in both group chat and the customer-requested dedicated "ИИ-гид Алеся" section. Both now use exactly the same travel scope.
2. Removed active Alesya platform mutation behavior from the strict runtime: no add/remove route stop, date/budget/transport changes, route rebuild, or ACTION execution.
3. Detached the strict Alesya runtime from hotel/restaurant/cafe/gas/pharmacy live-service widgets. Legacy modules/endpoints remain in the tree for compatibility, but the active Alesya entrypoints no longer import/call them.
4. Added two-pass LLM flow:
   - Pass 1: semantic analyzer receives the full user message + recent dialogue + fresh trip context and returns internal JSON (scope, primary/secondary intents, entities, resolved references, semantic retrieval query, clarification flag, mutation-request flag).
   - Retrieval uses the semantic query, not the first matching keyword.
   - Pass 2: receives original user message + analyzer JSON + dialogue + fresh trip context + RAG/web grounding and writes the answer.
5. Clarification is now allowed only for true unresolved ambiguity. Alesya must not ask the user to choose a category when the question can be understood from context.
6. Added fresh server-side trip context endpoint for Alesya. It includes the current persisted route, actual calendar/activity schedule, and currentCity when the requesting user's shared live location can be reverse-geocoded. Unknown city stays unknown and is not copied from departure/destination.
7. Group chat passes the requesting user's current shared live location to the strict Alesya pipeline. Dedicated guide does the same.
8. Web search stays enabled but is a last fallback after canonical catalog/RAG. Generic catalog fallback rows no longer falsely suppress web just because they exist.
9. Strict Alesya RAG calls disable live transport-provider enrichment; persisted route legs and RAG remain available for logistics questions.
10. Updated Alesya architecture docs and QA to the strict-TZ contract.

IMPORTANT COMPATIBILITY NOTE
Legacy action/live-service source files are intentionally not deleted by this ZIP because other historical UI/card compatibility code can still import them. They are detached from the active group-chat/dedicated-guide runtime, so Alesya cannot execute them. Physical dead-code deletion should be done only after a separate dependency cleanup, not by a ZIP that cannot safely delete files on an existing worktree.

LOCAL CHECKS PERFORMED IN PATCH WORKTREE
- node qa/verify-alesya-tz-contract.mjs -> 19/19 PASS
- TypeScript parser syntax check of 11 changed TS/TSX runtime files -> 11/11 clean
- node --check qa/alesya.mjs -> PASS

FULL PROJECT TYPECHECK/BUILD MUST RUN ON USER MACHINE BECAUSE THE SHARED ARCHIVE HAS NO node_modules.

INSTALL / VERIFY (PowerShell)

Backend:
  cd C:\vandrouka\server
  npm run type-check
  npm run build

Client:
  cd C:\vandrouka\client
  npm run check:i18n
  npm run type-check
  Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
  npm run build:prod

Static contract check:
  cd C:\vandrouka
  node qa\verify-alesya-tz-contract.mjs

If the local AI provider/test environment is running, live QA:
  npm run qa:alesya

Restart backend + frontend after successful build.

MANUAL SMOKE
A. Multi-intent:
   "Мы завтра сначала Несвиж, потом Мир. Что посмотреть по дороге и сколько ехать?"
   Expected: answers both aspects; no "which category?" question.

B. Reference resolution:
   1) "Расскажи про Мирский замок"
   2) "А он далеко от нашей следующей точки?"
   Expected: resolves "он" from dialogue when context is sufficient.

C. Off-topic in BOTH group chat and dedicated guide:
   "Почему небо голубое?"
   Expected: short Belarus-travel scope refusal.

D. Mutation:
   "Добавь Мирский замок после Несвижа"
   Expected: Alesya does NOT change the trip and does NOT claim it did. No action payload.

E. Calendar:
   Ask what is scheduled today/next and at what time.
   Expected: uses current persisted calendar times, not just route day numbers.

F. Current city:
   With live-location sharing enabled, ask "Что интересного рядом со мной?"
   Expected: current city comes from shared location. Without location it stays unknown; departure city is not substituted.

G. Web fallback:
   Stable known-place question should normally use catalog/RAG. A current fact absent from internal grounding may use WebSearch. Web must not create a new canonical POI recommendation.
