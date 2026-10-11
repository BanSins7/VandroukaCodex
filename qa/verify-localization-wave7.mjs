import fs from "node:fs";
import assert from "node:assert/strict";

function read(path) { return fs.readFileSync(path, "utf8"); }
function check(title, cb) {
  try { cb(); console.log(`PASS ${title}`); }
  catch (error) { console.error(`FAIL ${title}: ${error.message}`); process.exitCode = 1; }
}
const copy = read("server/src/lib/publicMessageCopy.ts");
const auth = read("server/src/auth/routes.ts");
const friends = read("server/src/friends/routes.ts");
const invite = read("server/src/trips/routes/members.ts");
const api = read("client/src/lib/apiClient.ts");
const ai = read("client/src/lib/alesyaChatReply.ts");
const pdf = read("client/src/lib/pdfExport.ts");
const reminder = read("server/src/notifications/tripReminders.ts");

for (const [name, start, end] of [
  ["email verification", "export function emailVerificationCopy", "export function passwordResetEmailCopy"],
  ["password reset", "export function passwordResetEmailCopy", "export function friendRequestEmailCopy"],
  ["friend invitation", "export function friendRequestEmailCopy", "export function tripInviteEmailCopy"],
  ["trip invitation", "export function tripInviteEmailCopy", "export function actionEmailHtml"],
]) {
  check(`${name} has all four localizations`, () => {
    const part = copy.split(start)[1]?.split(end)[0];
    assert.ok(part, "function not found");
    for (const locale of ["ru", "be", "en", "zh"]) {
      assert.match(part, new RegExp(`\\b${locale}:\\s*\\{`));
    }
  });
}
check("email HTML escapes user-authored trip names and recipient URL", () => {
  assert.match(copy, /escapeMessageHtml\(title\)/);
  assert.match(copy, /escapeMessageHtml\(intro\)/);
  assert.match(copy, /escapeMessageHtml\(url\)/);
  assert.match(copy, /escapeMessageHtml\(action\)/);
});
check("auth verification and reset mail use localized templates", () => {
  assert.match(auth, /emailVerificationCopy\(locale,/);
  assert.match(auth, /passwordResetEmailCopy\(userMessageLocale/);
  assert.doesNotMatch(auth, /subject: "Сброс пароля BELTRIP"/);
  assert.match(auth, /normalizePublicMessageLocale\(req\.get\("accept-language"\)\)/);
});
check("friend email resolves recipient language", () => {
  assert.match(friends, /friendRequestEmailCopy\(normalizePublicMessageLocale\(input\.language\)/);
  assert.match(friends, /language: invitee\.language/);
});
check("trip invite email resolves saved language and keeps tokens", () => {
  assert.match(invite, /tripInviteEmailCopy\(normalizePublicMessageLocale\(opts\.language\)/);
  assert.match(invite, /recipients\[0\]\?\.language \|\| requestLanguage/);
  assert.match(invite, /encodeURIComponent\(token\)/);
});
check("API requests send selected UI language through standard header", () => {
  assert.match(api, /headers\["Accept-Language"\] = selectedLocale/);
  assert.match(api, /getLocaleFromPath\(window\.location\.pathname\)/);
});
check("assistant fallback follows the selected language", () => {
  assert.match(ai, /localizedAlesyaUnavailable\(locale\)/);
  assert.match(ai, /detectAlesyaLanguage\(question, i18n\.language\)/);
  assert.doesNotMatch(ai, /return "Сейчас не удалось получить ответ Алеси/);
});
check("readonly links keep original tokens and carry locale prefix", () => {
  assert.match(pdf, /withLocale\(path, selectedLocale\)/);
  assert.match(pdf, /localizeGeneratedShareUrl\(result\.url\)/);
  assert.match(pdf, /join\|shared-trip/);
});
check("trip reminders support four languages", () => {
  for (const locale of ["ru", "be", "en", "zh"]) assert.match(reminder, new RegExp(`\\b${locale}:\\s*\\{`));
});
check("shared itinerary and PDF dictionaries include all user-facing keys", () => {
  for (const locale of ["ru", "be", "en", "zh"]) {
    const dict = JSON.parse(read(`client/src/i18n/locales/${locale}/translation.json`));
    for (const key of ["readOnly", "notFoundText", "notice", "stops", "empty", "day"]) assert.ok(dict.sharedTrip?.[key], `sharedTrip.${key} (${locale})`);
    for (const key of ["routeMap", "route", "duration", "budget", "createdWith", "legDrive", "legTrain", "copyRouteLink", "shareRouteText"]) assert.ok(dict.pdf?.[key], `pdf.${key} (${locale})`);
  }
});
console.log(process.exitCode ? "Wave 7 QA failed" : "Wave 7 QA passed");
