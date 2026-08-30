import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(process.cwd());
let failures = 0;
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`);
  else { console.error(`FAIL ${label}${detail ? ` — ${detail}` : ''}`); failures += 1; }
}
function text(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

const removedCmsFiles = [
  'client/src/payload/components/Security.tsx',
  'client/src/payload/collections/Participants.ts',
  'client/src/payload/collections/Championships.ts',
  'client/src/payload/collections/JuryMembers.ts',
  'client/src/payload/collections/Opportunities.ts',
  'client/src/payload/collections/FaqItems.ts',
].filter((rel) => fs.existsSync(path.join(root, rel)));
check('legacy Payload CMS files are physically removed', removedCmsFiles.length === 0, removedCmsFiles.join(', '));

const eventDoc = JSON.parse(text('data/events-2024-05-05.json'));
const events = eventDoc.events ?? [];
check('05.05.2024 source snapshot contains exactly 179 events', events.length === 179, `count=${events.length}`);
check('source year remains 2024', eventDoc.sourceYear === 2024 && events.every((e) => e.sourceYear === 2024));
check('source event ids are unique', new Set(events.map((e) => e.id)).size === events.length);
check('source keys are unique', new Set(events.map((e) => e.sourceKey)).size === events.length);
check('exact source dates are never shifted out of 2024', events.every((e) => !e.eventDate || String(e.eventDate).startsWith('2024-')));
check('every source event has a display photo', events.every((e) => typeof e.image === 'string' && e.image.startsWith('/')));
check('Alexandria source event is preserved', events.some((e) => /Александрия собирает друзей/i.test(e.title)));
check('all source fallback assets exist in both landing bundles', [...new Set(events.map((e) => e.image))].every((image) =>
  fs.existsSync(path.join(root, 'client/public', image.slice(1))) && fs.existsSync(path.join(root, 'server/landing/public', image.slice(1)))));

const canonicalHash = 'e3ecef7f3e09c9ffaf72d5fde5a535e5be4aa60bf87898ecd1ea1568c55c6ff0';
check('snapshot carries the locked source SHA256', eventDoc.sourceSha256 === canonicalHash);

const eventData = text('server/landing/src/data/eventsData.ts') + text('client/src/landing/data/eventsData.ts');
check('calendar uses document snapshot, not legacy mock array', eventData.includes('eventsDocument2024.json') && !eventData.includes('const allEvents = ['));
check('selected-day + nearest-event calendar logic exists', eventData.includes('eventsForCalendarSelection') && eventData.includes('nearestEvents'));

const eventsRoute = text('client/src/app/api/cms/events/route.ts');
check('public events API exposes archive records', eventsRoute.includes("'archived'") || eventsRoute.includes('archived'));
check('public events API does not expose event provenance internals', !eventsRoute.includes('source_document:') && !eventsRoute.includes('source_key:') && !eventsRoute.includes('photo_source_url:'));

const landingEvents = text('client/src/payload/collections/LandingEvents.ts');
for (const field of ['verification_status','organizer','phone','email','contact_info','latitude','longitude','photo_source_type','photo_attribution','photo_license_code','source_document','source_year']) {
  check(`Payload Events field ${field}`, landingEvents.includes(`name: "${field}"`));
}
check('Payload Events includes archive lifecycle', landingEvents.includes('value: "archived"'));
check('Payload Events refuses silently shifting historical dates', /старые даты[^\n]{0,120}перенос|перенос[^\n]{0,120}старые даты/i.test(landingEvents));

const migrationIndex = text('client/src/payload/migrations/index.ts');
check('Payload Events import migration is registered', migrationIndex.includes('20260824_150000_events_document_import'));
check('event document CMS sync command exists', text('client/package.json').includes('cms:sync-events-document'));

const guest = text('server/src/guestPlanner/service.ts');
check('Guest Planner no longer returns provenance sourceUrl', !guest.includes('sourceUrl: safeSourceUrl(row.source_url)'));

const contracts = text('server/src/catalog/contracts.ts');
const themeTags = [
  'unesco-world-heritage','unesco-tentative','unesco-intangible','eco-tourism','religious-tourism','ethno-tourism',
  'military-history','gastronomic-tourism','active-tourism','agritourism','event-tourism','educational-tourism',
  'business-tourism','industrial-tourism','hunting-tourism','national-park','nature-reserve','zakaznik','ramsar','biosphere',
];
for (const tag of themeTags) check(`catalog taxonomy ${tag}`, contracts.includes(`"${tag}"`));

const registry = text('server/src/catalog/belarusByRegistry.ts');
for (const key of ['alexandria-kupalle','zditovo-st-nikita-wooden-church','kalyadnyya-tsari-semezhava','budslav-fest','yuravski-karahod-pahost','neglyubka-textile-tradition','belaz-industrial-tour','mtz-industrial-tour','belexpo-business-venue']) {
  check(`official registry entry ${key}`, registry.includes(`"${key}"`));
}
check('Alexandria registry has real coordinates', registry.includes('coordinates: [54.319444, 30.281111]'));
check('Wooden Polesye Tentative property has a real Zditovo anchor', registry.includes('coordinates: [52.196579, 24.059212]') && registry.includes('unescoTentativeWoodenPolesye'));
check('UNESCO ICH official source is attached to intangible anchors', registry.includes('unescoIchBelarus') && registry.includes('https://ich.unesco.org/en/state/belarus-BY?info=elements-on-the-lists'));
check('Negliubka status is urgent safeguarding, not representative', registry.includes('нуждающегося в срочной охране') && !/neglyubka-textile-tradition[\s\S]{0,1200}Репрезентативный список/.test(registry));
check('Alexandria registry is event + ethno + agritourism', /alexandria-kupalle[\s\S]{0,1000}event-tourism/.test(registry) && /alexandria-kupalle[\s\S]{0,1000}ethno-tourism/.test(registry) && /alexandria-kupalle[\s\S]{0,1000}agritourism/.test(registry));

const release = text('server/scripts/validateOfficialCatalogRelease.ts');
check('catalog release requires high-resolution stored WebP', release.includes('lcp.width >= 1200') && release.includes('lcp.height >= 675') && release.includes('lcp.webp IS NOT NULL'));
check('Ossownitza low-resolution exception is exact + rights-gated',
  release.includes("registryKey'='struve-ossownitza") &&
  release.includes("lcp.width = 920") && release.includes("lcp.height = 609") &&
  release.includes("proprietary-approved") && release.includes("https://whc.unesco.org/uploads/nominations/1187.pdf"));
const ossownitzaImport = text('server/scripts/importV10OssownitzaUnescoPhoto.ts');
check('Ossownitza UNESCO import is preview-first and requires explicit rights confirmation',
  ossownitzaImport.includes('--confirm-rights') && ossownitzaImport.includes('PREVIEW ONLY') &&
  ossownitzaImport.includes('NATIVE_WIDTH = 920') && ossownitzaImport.includes('NATIVE_HEIGHT = 609') &&
  !ossownitzaImport.includes('.resize('));
check('catalog release requires Alexandria', release.includes("registryKey'='alexandria-kupalle"));
check('catalog release requires Wooden Polesye Tentative anchor', release.includes("registryKey'='zditovo-st-nikita-wooden-church") && release.includes('woodenPolesyeOk'));
check('catalog release requires at least 9 Tentative visitable cards', release.includes('UNESCO Tentative visitable cards') && release.includes('min: 9'));
check('catalog release requires intangible UNESCO coverage', release.includes('UNESCO Intangible geographic anchors'));
for (const label of ['Agritourism / rural festival anchors','Event tourism','Business tourism','Educational tourism','Industrial tourism','Active tourism','Gastronomic tourism']) {
  check(`catalog release coverage gate ${label}`, release.includes(label));
}
check('Alexandria release gate requires event + ethno tags', release.includes("'ethno-tourism'=ANY(lc.theme_tags)") && release.includes("'event-tourism'=ANY(lc.theme_tags)"));

const importer = text('server/src/catalog/belarusBy.ts');
check('official source upsert stores per-entry registryKey', importer.includes('registryKey') && importer.includes('metadata_json=COALESCE(existing.metadata_json'));

const autoPhotos = text('server/scripts/autoApproveBelarusByPhotos.ts');
check('photo auto-approval only accepts verified Wikimedia rights', autoPhotos.includes('candidate.provider !== "wikimedia"') && autoPhotos.includes('rightsVerified'));
check('photo auto-approval requires large source image', autoPhotos.includes('< 1400') && autoPhotos.includes('< 700'));
check('photo release can require all entries', autoPhotos.includes('--require-all'));
check('photo scan replaces low-resolution official images', autoPhotos.includes('lcp.width < 1200') && autoPhotos.includes('lcp.height < 675'));
const photoPipeline = text('server/src/catalog/photos.ts');
check('stored catalog WebP pipeline keeps high-resolution output', photoPipeline.includes('const MAX_WIDTH = 1600') && photoPipeline.includes('const WEBP_QUALITY = 86'));

const deploy = text('deploy.sh');
check('deploy synchronizes server scripts', deploy.includes('server/scripts/'));
check('deploy applies server SQL migrations', deploy.includes('npm run migrate'));
check('deploy applies Payload migrations', deploy.includes('payload:migrate'));
check('deploy syncs document events into CMS', deploy.includes('cms:sync-events-document'));
check('deploy can run strict official content release', deploy.includes('RUN_OFFICIAL_CONTENT_RELEASE'));
check('deploy reads production landing env and defaults to BELTRIP domain', deploy.includes('.env.production') && deploy.includes('https://beltripplanner.com') && !deploy.includes('https://vandrouka.by'));

const secretFiles = [
  'client/.env.local','server/.env.local','server/landing/.env.local','server/geoapify.local.key',
].filter((rel) => fs.existsSync(path.join(root, rel)));
check('push-ready tree contains no local env/key files', secretFiles.length === 0, secretFiles.join(', '));

const packageJson = JSON.parse(text('server/package.json'));
check('strict catalog release preflight is in chain', String(packageJson.scripts['catalog:release:belarus-by']).startsWith('npm run catalog:release:preflight'));
check('strict catalog release validates Alesya RAG after indexing', String(packageJson.scripts['catalog:release:belarus-by']).endsWith('npm run catalog:release:validate-rag'));
const ragRelease = text('server/scripts/validateOfficialCatalogRag.ts');
check('Alesya RAG release gate covers every official published card', ragRelease.includes("sourceRegistry'='belarus-by-v2") && ragRelease.includes("kc.id=('loc:' || lc.id)"));
check('Alesya RAG release gate covers critical UNESCO/Alexandria anchors', ragRelease.includes('zditovo-st-nikita-wooden-church') && ragRelease.includes('alexandria-kupalle') && ragRelease.includes('neglyubka-textile-tradition'));
const publicReleaseSmoke = text('scripts/release-official-content.sh');
check('public smoke covers Tentative, Intangible, national parks and reserve', publicReleaseSmoke.includes('tentative-zditovo.json') && publicReleaseSmoke.includes('intangible.json') && publicReleaseSmoke.includes('national-parks.json') && publicReleaseSmoke.includes('nature-reserve.json'));

if (failures) {
  console.error(`\n${failures} official-content readiness check(s) failed.`);
  process.exit(1);
}
console.log('\nOfficial content static readiness checks passed.');
