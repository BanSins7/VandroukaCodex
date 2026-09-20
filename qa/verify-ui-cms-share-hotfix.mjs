import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let passed = 0;
let failed = 0;
function check(name, ok) {
  if (ok) { console.log(`PASS ${name}`); passed += 1; }
  else { console.error(`FAIL ${name}`); failed += 1; }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

const landing = read('client/src/landing/components/Header.tsx');
const landingCss = read('client/public/landing/landing.css');
check('landing BELTRIP logo is explicitly bounded', landing.includes('beltrip-header-logo') && landing.includes('max-w-[112px]') && landing.includes('sm:max-w-[190px]') && landingCss.includes('.beltrip-header-logo') && landingCss.includes('height:36px') && landingCss.includes('height:48px'));

const tariffs = read('client/src/components/pages/TariffsContent.tsx');
const tariffsCss = read('client/src/components/pages/TariffsContent.module.scss');
check('escort secondary request CTA removed', !tariffs.includes('pricing.escortRequest'));
check('pricing CTA pinned to card bottom', tariffsCss.includes('.cardCta {') && tariffsCss.includes('margin-top: auto;'));

const settings = read('client/src/components/trip-workspace/TripSettingsView.tsx');
const settingsCss = read('client/src/components/trip-workspace/TripSettingsView.module.scss');
check('TravelRoute type imported', settings.includes('import type { TravelRoute } from "@/lib/ai";'));
check('export cards have spacing', settingsCss.includes('.dangerZone + .dangerZone') && settingsCss.includes('margin-top: $space-4;'));

const config = read('client/next.config.ts');
check('dev and prod Next build directories isolated', config.includes('distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next"'));

const share = read('server/src/trips/shareService.ts');
const members = read('server/src/trips/routes/members.ts');
check('readonly share uses canonical public app URL', share.includes('process.env.PUBLIC_APP_URL ?? process.env.FRONTEND_URL'));
check('trip invite uses canonical public app URL', members.includes('process.env.PUBLIC_APP_URL ?? process.env.FRONTEND_URL'));

const browser = read('client/src/payload/components/ResourceBrowser.tsx');
const adminCss = read('client/src/payload/styles/admin.css');
const auth = read('server/src/auth/routes.ts');
check('CMS detects corrupted legacy names', browser.includes('looksLikeCorruptedText') && browser.includes('Повреждённый текст'));
check('CMS checkbox editor layout fixed', adminCss.includes('.vandrouka-editor input[type="checkbox"]'));
check('Google OAuth repairs damaged display names', auth.includes('hasCorruptedDisplayName(user.name)'));

console.log(`${passed}/${passed + failed} hotfix checks passed`);
process.exitCode = failed ? 1 : 0;
