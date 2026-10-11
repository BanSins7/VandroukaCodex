import assert from "node:assert/strict";
import fs from "node:fs";

let passed = 0;
function check(label, run) {
  try { run(); passed++; console.log(`PASS ${label}`); }
  catch (error) { console.error(`FAIL ${label}: ${error.message}`); process.exitCode = 1; }
}
const read = (name) => fs.readFileSync(name, "utf8");
const route = read("server/src/notifications/routes.ts");
const reminder = read("server/src/notifications/tripReminders.ts");
const center = read("client/src/components/NotificationCenter.tsx");
const pdf = read("client/src/lib/pdfExport.ts");

check("reminder read-time localization uses structured DB event and trip data", () => {
  assert.match(route, /LEFT JOIN calendar_events ce/);
  assert.match(route, /LEFT JOIN trips tr/);
  assert.match(route, /ce\.trip_id::text = n\.trip_id::text/);
  assert.match(route, /buildReminderCopy\(\{/);
  assert.match(route, /locale, offsetMinutes: offset as 1440 \| 60/);
});
check("other notifications retain original titles and authored messages", () => {
  assert.match(route, /row\.type === "reminder"/);
  assert.match(route, /\{ title: row\.title, message: row\.message \}/);
  assert.match(route, /const localized = canRelocalize/);
});
check("notification list uses selected UI language and refetches after switch", () => {
  assert.match(center, /headers: \{ "Accept-Language": i18n\.language \}/);
  assert.match(center, /\[i18n\.language, onUnreadCountChange, user\?\.id\]/);
});
check("reminder email uses a localized action path without rewriting in-app route", () => {
  assert.match(reminder, /const localizedActionUrl = `\/\$\{reminderLocale\(row\.profile_json\)\}\$\{actionUrl\}`/);
  assert.match(reminder, /\$\{publicOrigin\}\$\{localizedActionUrl\}/);
  assert.match(reminder, /const actionUrl = `\/dashboard\/trip\/\$\{row\.trip_id\}\/calendar`/);
});
check("Simplified Chinese PDFs use a separate font, not unverified Roboto glyphs", () => {
  assert.match(pdf, /pdfLocale\(locale\) === "zh" \? CJK_FONT_FAMILY : "Roboto"/);
  assert.match(pdf, /if \(pdfLocale\(locale\) === "zh"\) await prepareChinesePdfFont\(pdfMake\)/);
  assert.match(pdf, /if \(pdfMake\.setFonts\) pdfMake\.setFonts\(fonts\)/);
  assert.equal((pdf.match(/defaultStyle: \{ font: pdfDefaultFont\(locale\) \}/g) || []).length,3);
});
check("font failures never create fake unreadable Chinese PDFs", () => {
  assert.match(pdf, /const CJK_FONT_ERROR = "BELTRIP_CJK_FONT_REQUIRED"/);
  assert.match(pdf, /if \(buffer\.byteLength < 1024/);
  assert.match(pdf, /bytes\[0\] === 0 && bytes\[1\] === 1/);
  assert.match(pdf, /tr\("cjkFontRequired", locale\)/);
  assert.match(pdf, /const response = await fetch\(CJK_FONT_URL/);
});
check("CJK font is local and is not embedded in a source patch", () => {
  assert.match(pdf, /const CJK_FONT_URL = "\/fonts\/beltrip-cjk-regular\.ttf"/);
  assert.doesNotMatch(pdf, /https?:\/\/[^\s]*\.(?:ttf|otf)/);
});
check("localized PDF failure text is available in all four language dictionaries", () => {
  for (const locale of ["ru", "be", "en", "zh"]) {
    const dict = JSON.parse(read(`client/src/i18n/locales/${locale}/translation.json`));
    assert.ok(dict.pdf.cjkFontRequired.length >= 10, `${locale} missing`);
    assert.doesNotMatch(dict.pdf.cjkFontRequired, /client\/public|\.ttf/);
  }
});
if (!process.exitCode) console.log(`LOCALIZATION WAVE 7B: ${passed}/${passed} passed`);
