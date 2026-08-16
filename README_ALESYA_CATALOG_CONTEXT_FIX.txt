Vandrouka — Alesya catalog/context fix

What changed
- Alesya now keeps up to 10 latest participant messages + 10 latest Alesya messages, preserving chronology.
- Short follow-ups like "да поставь точку" can resolve the place from the recent dialogue (including "что такое X" and Alesya's prior add-to-route offer).
- Tourist route additions no longer geocode/create arbitrary POIs. Tourist stops must resolve to a real location_catalog card.
- Deterministic Alesya route actions carry catalogId; model add-stop actions are server-bound to location_catalog RAG hits and dropped if not catalog-backed.
- Route cards/widgets also resolve through location_catalog; unresolved tourist stops fail safely instead of becoming custom POIs.
- Place recommendation queries use Vandrouka catalog/RAG and do not fall back to web POIs.
- Web snippets may still provide current factual context, but no longer auto-create location_catalog POIs.
- "X in route" badge removed from Interesting Places header.
- Interesting Events / event catalog was NOT changed.

QA
  cd C:\vandrouka
  npm run qa:alesya-catalog-context

Build
  cd C:\vandrouka\server
  npm run build

  cd C:\vandrouka\client
  Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue
  npm run build:prod

Suggested local checks
1) Ask Alesya about a catalog place, then reply: "да поставь точку".
2) Ask for 3 quiet places by water; every recommended tourist POI should correspond to a Vandrouka catalog card.
3) Ask to add a made-up place that is not in the catalog; Alesya must refuse/ask for a catalog place rather than geocode it.
4) Open Interesting Places; the "N in route" badge should be gone.
