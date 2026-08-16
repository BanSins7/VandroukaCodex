import fs from 'node:fs';

const read = (file) => fs.readFileSync(file, 'utf8');
const checks = [];
const check = (name, pass) => {
  checks.push({ name, pass: Boolean(pass) });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
};

const dialogue = read('client/src/lib/alesyaDialogue.ts');
const chatReply = read('client/src/lib/alesyaChatReply.ts');
const actions = read('client/src/lib/alesyaActions.ts');
const routeReply = read('client/src/lib/alesyaRouteReply.ts');
const ragContext = read('client/src/lib/ragContext.ts');
const groupChat = read('client/src/app/api/ai/group-chat/route.ts');
const core = read('client/src/lib/alesyaCore.ts');
const locations = read('client/src/components/trip-workspace/TripLocationsView.tsx');
const routePlanning = read('client/src/onboarding/RoutePlanningStep.tsx');
const retriever = read('server/src/rag/retriever.ts');

check('Alesya keeps last 10 user turns', /slice\(-perRoleLimit\)/.test(dialogue) && /message\.type !== "ai"/.test(dialogue));
check('Alesya keeps last 10 own turns', /message\.type === "ai"/.test(dialogue) && /const keep = new Set/.test(dialogue));
check('short follow-up understands what-is context', /что\\s\+такое/.test(chatReply));
check('route mutations no longer geocode tourist POIs', !chatReply.includes('geocodeBelarusPlace'));
check('catalog actions carry catalogId', /catalogId: (?:replacement|item|exact)\.id/.test(chatReply));
check('Alesya tourist route rejects non-catalog stop', routeReply.includes('Alesya tourist stop is not a Vandrouka catalog card'));
check('direct catalogId is verified before route insert', /locations\/catalog\?ids=/.test(routeReply));
check('action executor forwards catalogId', /catalogId: String\(action\.payload\.catalogId/.test(actions));
check('model add-stop actions are bound to RAG catalog hits', groupChat.includes('bindTouristActionsToCatalog') && groupChat.includes('source === "location_catalog"'));
check('RAG prompt forbids non-catalog POI recommendations', ragContext.includes('должен присутствовать именно в блоке «Места из каталога Vandrouka»'));
check('Alesya core forbids web-memory POI creation', core.includes('Новую точку в маршрут можно брать только из каталога Vandrouka'));
check('recommendation queries do not fall back to web POIs', retriever.includes('PLACE_RECOMMENDATION_PATTERN') && retriever.includes('if (PLACE_RECOMMENDATION_PATTERN.test(q)) return false'));
check('web snippets no longer auto-write POIs to catalog', !retriever.includes('enrichCatalogFromSnippets'));
check('catalog RAG exposes stable card id', retriever.includes('ID карточки:'));
check('Interesting Places route-count badge removed', !locations.includes('tripWorkspace.locations.inRouteCount'));
check('onboarding Alesya picks stay database-backed', !routePlanning.includes('@/constants/attractions') && routePlanning.includes('fetchCatalogSuggestionsForGoal') && routePlanning.includes('/api/ai/onboarding-route'));

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} Alesya catalog/context checks passed`);
if (failed.length) process.exit(1);
