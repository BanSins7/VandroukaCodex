import assert from "node:assert/strict";
import fs from "node:fs";
const read = (path) => fs.readFileSync(path, "utf8");
let passed=0;
function check(name, callback) { try { callback(); passed++; console.log('PASS '+name); } catch (error) { console.error('FAIL '+name+': '+error.message); process.exitCode=1; }}
const api = read('server/src/lib/publicApiLocalization.ts');
const server = read('server/src/index.ts');
const route = read('client/src/app/api/ai/route/route.ts');
const chat = read('client/src/app/api/ai/chat/route.ts');
const lang = read('client/src/lib/alesyaLocalization.ts');
const notification = read('server/src/notifications/routes.ts');
check('6B translations cover 48 known errors and all four languages',()=>{
  const fragment=api.match(/const MESSAGES:[\s\S]*?= (\{[\s\S]*?\});\s*\/\*\* Also exposed/)?.[1];
  assert.ok(fragment,'translation object');
  const mapping=JSON.parse(fragment);
  assert.equal(Object.keys(mapping).length,48);
  for(const [name, values] of Object.entries(mapping)){
    assert.ok(name.trim());
    for(const locale of ['ru','be','en','zh']) assert.ok(values[locale]?.trim(),`${name} ${locale}`);
  }
});
check('6B response middleware only touches known public error messages',()=>{
  assert.match(api,/res\.statusCode >= 400/);
  assert.match(api,/typeof payload\.error === "string"/);
  assert.match(api,/MESSAGES\[error\]\?\.\[locale\] \?\? error/);
  assert.match(api,/sendJson\(\{ \.\.\.payload, error: localizedSystemError/);
  assert.doesNotMatch(api,/publicApiLocalization\.ts[\s\S]*?JSON\.parse\(req/);
});
check('6B middleware is inserted before user routes (but after JSON parser)',()=>{
  const json=server.indexOf('app.use(express.json({ limit: "5mb" }))');
  const middle=server.indexOf('app.use(localizePublicApiErrors)');
  const trips=server.indexOf('app.use("/api/trips", tripsRouter)');
  assert.ok(json>=0 && middle>json && trips>middle);
});
check('7C route summaries and durations have BE EN ZH values',()=>{
  assert.match(route,/type RouteLocale = "ru" \| "be" \| "en" \| "zh"/);
  assert.match(route,/const t = \(ru: string, en: string, be: string, zh: string\)/);
  assert.match(route,/"1 дзень", "1 天"/);
  assert.match(route,/"2–3 дні", "2–3 天"/);
  assert.match(route,/"Маршрут пабудаваны толькі/);
  assert.match(route,/"路线仅使用/);
});
check('7C route uses verified localized names, no fabricated place IDs',()=>{
  assert.match(route,/place\.names\?\.\[locale\]\?\.trim\(\)/);
  assert.match(route,/name: displayName\(place\)/);
  assert.match(route,/const selectedSet = new Set\(selectedIds\)/);
  assert.match(route,/selectedSet\.has\(place\.id\)/);
  assert.match(route,/const fallbackLocale = routeLocale/);
});
check('7C scope refusals are localized without changing original scope authorization',()=>{
  assert.match(chat,/localizedAlesyaScopeReply\(scope\.type, outputLanguage\)/);
  assert.match(chat,/const scope = await classifyAlesyaScope/);
  assert.match(chat,/!scope\.allowed && scope\.reply/);
  for(const locale of ['ru','be','en','zh']) assert.match(lang,new RegExp(`\\b${locale}: \\{ "off-topic"`));
});
check('7C language is included with Alesya prompt and failure messages',()=>{
  assert.match(chat,/outputLanguage,/);
  assert.match(chat,/locale: typeof context\?\.locale/);
  assert.match(chat,/localizedAlesyaUnavailable\(detectAlesyaLanguage\("", interfaceLocale\)\)/);
});
check('7C relocalizes only structured invitation types linked to verified records',()=>{
  for(const table of ['friend_invites fi_request','friend_invites fi_accepted','trip_group_invites tgi','users friend_request_actor','users friend_accepted_actor','users trip_invite_actor']) assert.ok(notification.includes(table),table);
  assert.match(notification,/row\.type === "group" && row\.invite_kind && row\.invite_actor/);
  assert.match(notification,/invitation \?\? \{ title: row\.title, message: row\.message \}/);
  for(const kind of ['friend-request','friend-accepted','trip-invite']) assert.ok(notification.includes(`kind === "${kind}"`));
});
check('7C never overwrites stored notifications or handwritten messages',()=>{
  assert.match(notification,/SELECT n\.id/);
  assert.doesNotMatch(notification, /UPDATE user_notifications SET title/i);
});
check('7C font provisioning does not redistribute font binaries',()=>{
  const helper=read('tools/install-beltrip-cjk-font.ps1');
  assert.match(helper,/Parameter\(Mandatory=\$true\)/);
  assert.match(helper,/Type INSTALL/);
  assert.match(helper,/client\\public\\fonts/);
  assert.ok(!fs.existsSync('client/public/fonts/beltrip-cjk-regular.ttf'));
});
if(!process.exitCode) console.log(`WAVES 6B+7C: ${passed}/${passed} passed`);
