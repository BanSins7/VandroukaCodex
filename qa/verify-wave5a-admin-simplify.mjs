import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const browser=read('client/src/payload/components/ResourceBrowser.tsx');
const nav=read('client/src/payload/components/AdminNavLinks.tsx');
const icon=read('client/src/payload/components/AdminIcon.tsx');
const css=read('client/src/payload/styles/admin.css');
const toast=read('client/src/payload/components/AdminToast.tsx');
const backend=read('client/src/app/api/admin/operations/users/[id]/route.ts');
const def=read('client/src/admin/resources.ts');
const tests=[
['Onboarding step no longer listed in user table', /users:\s*\["email", "name", "is_verified", "profile_complete", "created_at"\]/.test(browser)],
['User editor only contains name and verified switch', /users:\s*\[\s*\{ key: "name", label: "Имя", section: "main"/.test(browser) && /key: "is_verified", label: "Email подтверждён", section: "main"/.test(browser) && !/key: "onboarding_step", label:/.test(browser) && !/key: "profile_complete", label:/.test(browser)],
['User editor renders no card sections', browser.includes('resource === "users" ? <div className="vandrouka-user-editor-flat">') && css.includes('.vandrouka-user-editor-flat')],
['User PATCH sends only the visible fields', /if \(resource === "users"\) return \{\s*name: row.name,\s*isVerified: Boolean\(row.is_verified\),\s*\}/.test(browser)],
['Backend user schema still preserves legacy fields', backend.includes('onboardingStep:') && backend.includes('profileComplete:')],
['Invitations hidden only from CMS links and table', !nav.includes('["Приглашения", "invites"]') && !/  invites: \{ title: "Приглашения"/.test(browser) && def.includes('  invites: {')],
['Planning has capital P', browser.includes('planning: "Planning"')],
['All JSON detail actions relabeled', !browser.includes('>Подробнее</button>') && browser.includes('>JSON</button>')],
['Admin top-left cropped wordmark removed', icon.includes('return null;') && !icon.includes('Администрирование')],
['Date ordering prevalidated before network writes', browser.includes('if (start && end && end < start)') && browser.includes('showToast("Дата окончания не может быть раньше даты начала")')],
['Toast refreshes timer for repeated invalid submissions', browser.includes('useAdminToast()') && toast.includes('version: (previous?.version ?? 0) + 1') && toast.includes('window.clearTimeout(id)') && toast.includes('[toast]')],
['Toast dismissible and above edit drawer', toast.includes('aria-label="Закрыть уведомление"') && toast.includes('createPortal') && css.includes('z-index: 12000') && css.includes('.vandrouka-admin-toast')],
];
let failed=0;
for(const [name,ok] of tests){console.log(`${ok?'PASS':'FAIL'} ${name}`);if(!ok)failed++;}
console.log(`Wave 5A CMS usability static regression: ${tests.length-failed}/${tests.length} passed`);
if(failed)process.exit(1);
