import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const json = (rel) => JSON.parse(read(rel));
const checks = [];
const check = (name, ok, detail='') => checks.push({name, ok:Boolean(ok), detail});
const has = (text, needle) => text.includes(needle);
const valueAt = (obj, dotted) => dotted.split('.').reduce((v,k)=>v && v[k], obj);

const gp = read('client/src/components/guest-planner/GuestPlannerClient.tsx');
const gpLib = read('client/src/lib/guestPlanner.ts');
const tariffs = read('client/src/components/pages/TariffsContent.tsx');

check('7: duplicate departure field removed', !has(gp, 'guestPlanner.fields.departure")') && has(gp, 'guestPlanner.fields.country') && has(gp, 'guestPlanner.fields.city'));
check('7: city is the validated departure field', has(gp, 'form.departure.city.trim().length < 2'));
check('7: visible city/country rebuild departure label', has(gp, 'const label = [current.departure.city.trim(), country.trim()]') && has(gp, 'const label = [city.trim(), current.departure.country.trim()]'));
check('7b: date fields force native picker instead of ambiguous manual typing', has(gp, 'onKeyDown={blockManualDateTyping}') && has(gp, 'openDatePicker(event.currentTarget)'));
check('7b: trip start cannot be before today', has(gp, 'min={minStartDate}'));
check('7b: trip end is capped at 60 days after start', has(gp, 'max={maxEndDate}') && has(gp, 'addDaysIso(form.startDate, 60)'));
check('7b: travelers input can be cleared and retyped', has(gp, 'value={travelersInput}') && has(gp, 'setTravelersInput("")') && has(gp, 'Math.min(8, Math.max(1, Number(digits)))'));
check('7b: budget input can be cleared and strips leading zeroes', has(gp, 'value={budgetInput}') && has(gp, 'setBudgetInput("")') && has(gp, 'digits.replace(/^0+(?=\\d)/, "")'));

check('8: guest planner has step 4', has(gp, 'type Step = 1 | 2 | 3 | 4') && has(gpLib, 'step: 1 | 2 | 3 | 4'));
check('8: step 4 transport view exists', has(gp, 'data-testid="guest-transport"') && has(gp, 'guestPlanner.transport.paywallText'));
check('8: preview leads to transport', has(gp, 'data-testid="guest-transport-next"') && has(gp, 'goToStep(4)'));
check('8: reload of step 3/4 safely restores to places', has(gp, 'restored && restored.step >= 3 ? 2'));

check('9: free tariff CTA uses planner route', /href=\{isFree\s*\?\s*plannerHref\s*:\s*withLocale/.test(tariffs));
check('9: bottom tariff CTA uses planner route', has(tariffs, '<Link href={plannerHref} className={styles.bottomCtaBtn}>'));

const locales = ['ru','en','be','zh'];
const neededKeys = [
  'guestPlanner.steps.transport',
  'guestPlanner.transport.title',
  'guestPlanner.transport.subtitle',
  'guestPlanner.transport.paywallTitle',
  'guestPlanner.transport.paywallText',
  'guestPlanner.transport.cta',
  'guestPlanner.actions.transport',
  'cooperation.title',
  'cooperation.catalogTab',
  'cooperation.eventTab',
];
for (const locale of locales) {
  const dict = json(`client/src/i18n/locales/${locale}/translation.json`);
  check(`i18n ${locale}: new keys present`, neededKeys.every((key) => typeof valueAt(dict, key) === 'string' && valueAt(dict, key).trim().length > 0));
}

for (const [slug, component] of [
  ['about','AboutContent.tsx'], ['contacts','ContactsContent.tsx'], ['privacy','PrivacyContent.tsx'], ['terms','TermsContent.tsx']
]) {
  const text = read(`client/src/components/pages/${component}`);
  check(`11: ${slug} reads CMS`, has(text, `useCmsPage("${slug}")`));
}
check('11: public CMS page endpoint exists', fs.existsSync(path.join(root, 'client/src/app/api/pages/[slug]/route.ts')));
check('11: rich-text renderer exists', fs.existsSync(path.join(root, 'client/src/components/pages/CmsRichText.tsx')));

const partnerRoute = read('server/src/routes/partnerRequests.ts');
const migration = read('server/migrations/042_partner_requests.sql');
const serverIndex = read('server/src/index.ts');
const cooperation = read('client/src/components/pages/CooperationContent.tsx');
const resources = read('client/src/admin/resources.ts');
const adminRoute = read('client/src/app/api/admin/operations/partner-requests/[id]/route.ts');
check('12: partner requests DB migration exists', has(migration, 'CREATE TABLE IF NOT EXISTS partner_requests'));
check('12: Express partner route mounted', has(serverIndex, 'app.use("/api/partner-requests", partnerRequestsRouter)'));
check('12: catalog request fields implemented', ['objectName','category','address','contactName','phone','email','description'].every((k)=>has(cooperation,k)));
check('12: event request fields implemented', ['eventName','eventDateTime','venue','category','participationCost','contactName','email','description','officialUrl'].every((k)=>has(cooperation,k)));
check('12: photo is decoded/re-encoded with sharp', has(partnerRoute, 'sharp(file.buffer)') && has(partnerRoute, '.jpeg('));
check('12: requests saved to DB', has(partnerRoute, 'INSERT INTO partner_requests'));
check('12: notification email attempted', has(partnerRoute, 'notifyPartnerRequest') && has(partnerRoute, 'sendMail'));
check('12: requests exposed in admin', has(resources, '"partner-requests"') && has(resources, 'FROM public.partner_requests'));
check('12: admin can update request status', has(adminRoute, 'UPDATE public.partner_requests SET status=$1'));

const failed = checks.filter((x)=>!x.ok);
for (const item of checks) console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) process.exit(1);
