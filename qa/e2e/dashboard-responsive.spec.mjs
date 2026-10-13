import { test, expect } from "@playwright/test";

const email = process.env.QA_ORGANIZER_EMAIL;
const password = process.env.QA_ORGANIZER_PASSWORD;
const pages = [
 "/ru/dashboard/trips", "/ru/dashboard/friends", "/ru/dashboard/news",
 "/ru/dashboard/profile", "/ru/dashboard/profile/edit", "/ru/dashboard/profile/notifications",
 "/ru/dashboard/profile/security", "/ru/dashboard/settings", "/ru/dashboard/groups",
 "/ru/dashboard/estimates", "/ru/dashboard/saved"
];
async function login(page) {
 await page.goto("/ru/auth", {waitUntil:"domcontentloaded"});
 await page.getByRole("button",{name:"Принять",exact:true}).click({timeout:2000}).catch(()=>{});
 await page.getByLabel("Электронная почта",{exact:true}).fill(email);
 await page.getByLabel("Пароль",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await page.waitForURL(/\/ru\/(dashboard|onboarding|register)/,{timeout:15000});
}
async function overflow(page){
 return page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
}
for(const width of [320,360,390,600,768,820,1024,1025]){
 test("dashboard routes are reachable without page overflow at "+width+"px",async({page})=>{
  test.skip(!email||!password,"Disposable QA account required");
  test.setTimeout(140000);
  await page.setViewportSize({width,height:850});
  await login(page);
  for(const path of pages){
   const response=await page.goto(path,{waitUntil:"domcontentloaded"});
   expect.soft(response?.status()??200,path+" HTTP").toBeLessThan(400);
   await expect(page.locator("body")).not.toBeEmpty();
   expect.soft(await overflow(page),path+" horizontal scroll").toBeLessThanOrEqual(2);
  }
 });
}
for(const width of [390,768,820,1024,1025]){
 test("personal navigation remains usable at "+width+"px",async({page})=>{
  test.skip(!email||!password,"Disposable QA account required");
  await page.setViewportSize({width,height:900});
  await login(page);
  await page.goto("/ru/dashboard/trips",{waitUntil:"domcontentloaded"});
  const compact=page.locator('[class*="mobileBottomNav"]');
  const sidebar=page.locator("aside").first();
  if(width<=1024){
   await expect(compact).toBeVisible();
   await expect(sidebar).toBeHidden();
   await expect(compact.locator("button")).toHaveCount(3);
  }else {
   await expect(compact).toBeHidden();
   await expect(sidebar).toBeVisible();
  }
 });
}
test("notifications are closable with Escape and focus restoration",async({page})=>{
 test.skip(!email||!password,"Disposable QA account required");
 await page.setViewportSize({width:390,height:844});
 await login(page);
 await page.goto("/ru/dashboard/trips",{waitUntil:"domcontentloaded"});
 const trigger=page.getByRole("button",{name:/уведомлени/i}).first();
 await expect(trigger).toBeVisible();
 await trigger.click();
 const modal=page.getByRole("dialog",{name:/уведомлени/i});
 await expect(modal).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(modal).toHaveCount(0);
 await expect(trigger).toBeFocused();
});
test("settings compact tabs remain tappable on phone and tablet",async({page})=>{
 test.skip(!email||!password,"Disposable QA account required");
 await login(page);
 for(const width of [320,390,820,1024]){
  await page.setViewportSize({width,height:844});
  await page.goto("/ru/dashboard/settings",{waitUntil:"domcontentloaded"});
  const tabs=page.getByRole("tablist");
  await expect(tabs).toBeVisible();
  const first=tabs.getByRole("tab").first();
  await expect(first).toBeVisible();
  expect(await first.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
 }
});
