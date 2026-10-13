import { test, expect } from "@playwright/test";

const email=process.env.QA_ORGANIZER_EMAIL;
const password=process.env.QA_ORGANIZER_PASSWORD;
const tripId=process.env.QA_RESPONSIVE_TRIP_ID;
const sections=["calendar","budget","group","settings","chat"];
async function auth(page){
 await page.goto("/ru/auth",{waitUntil:"domcontentloaded"});
 await page.getByRole("button",{name:"Принять",exact:true}).click({timeout:1500}).catch(()=>{});
 await page.getByLabel("Электронная почта",{exact:true}).fill(email);
 await page.getByLabel("Пароль",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await page.waitForURL(/\/ru\/(dashboard|onboarding|register)/,{timeout:20000});
}
async function horizontalOverflow(page){
 return page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
}
for(const width of [320,360,390,600,768,820,1024,1025]){
 test("trip workspace sections fit "+width+"px",async({page})=>{
  test.skip(!email||!password||!tripId,"Disposable QA account and trip ID required");
  test.setTimeout(150000);
  await page.setViewportSize({width,height:844});
  await auth(page);
  for(const section of sections){
   const response=await page.goto(`/ru/dashboard/trip/${encodeURIComponent(tripId)}/${section}`,{waitUntil:"domcontentloaded"});
   expect.soft(response?.status()??200,section+" HTTP").toBeLessThan(400);
   await expect(page.locator("body")).not.toBeEmpty();
   expect.soft(await horizontalOverflow(page),section+" global horizontal overflow").toBeLessThanOrEqual(2);
  }
 });
}
for(const width of [320,390,768,820,1024,1025]){
 test("trip menu and Escape behave correctly at "+width+"px",async({page})=>{
  test.skip(!email||!password||!tripId,"Disposable QA account and trip ID required");
  await page.setViewportSize({width,height:844});
  await auth(page);
  await page.goto(`/ru/dashboard/trip/${encodeURIComponent(tripId)}/calendar`,{waitUntil:"domcontentloaded"});
  const menu=page.locator('[aria-controls="trip-workspace-navigation"]');
  const panel=page.locator("#trip-workspace-navigation");
  if(width<=1024){
   await expect(menu).toBeVisible();
   await expect(panel).toHaveAttribute("inert","");
   await menu.click();
   await expect(panel).not.toHaveAttribute("inert","");
   await page.keyboard.press("Escape");
   await expect(panel).toHaveAttribute("inert","");
   await expect(menu).toBeFocused();
  }else{
   await expect(menu).toHaveCount(0);
   await expect(panel).toBeVisible();
  }
 });
}
test("calendar has a keyboard-scrollable horizontal week region",async({page})=>{
 test.skip(!email||!password||!tripId,"Disposable QA account and trip ID required");
 await page.setViewportSize({width:390,height:844});
 await auth(page);
 await page.goto(`/ru/dashboard/trip/${encodeURIComponent(tripId)}/calendar`,{waitUntil:"domcontentloaded"});
 const region=page.getByRole("region").filter({has:page.locator('[class*="dayColumn"]')}).first();
 await expect(region).toBeVisible();
 await region.focus();
 await expect(region).toBeFocused();
 const dims=await region.evaluate(el=>({w:el.clientWidth,s:el.scrollWidth}));
 expect(dims.s).toBeGreaterThan(dims.w);
});
test("trip settings tabs are roving-focus keyboard navigable",async({page})=>{
 test.skip(!email||!password||!tripId,"Disposable QA account and trip ID required");
 await page.setViewportSize({width:390,height:844});
 await auth(page);
 await page.goto(`/ru/dashboard/trip/${encodeURIComponent(tripId)}/settings`,{waitUntil:"domcontentloaded"});
 const nav=page.getByRole("tablist");
 await expect(nav).toBeVisible();
 const tabs=nav.getByRole("tab");
 await expect(tabs).toHaveCount(2);
 await tabs.first().focus();
 await page.keyboard.press("ArrowRight");
 await expect(tabs.nth(1)).toHaveAttribute("aria-selected","true");
 await expect(tabs.nth(1)).toBeFocused();
});
test("trip chat composer prevents iOS input zoom at 390px",async({page})=>{
 test.skip(!email||!password||!tripId,"Disposable QA account and trip ID required");
 await page.setViewportSize({width:390,height:844});
 await auth(page);
 await page.goto(`/ru/dashboard/trip/${encodeURIComponent(tripId)}/chat`,{waitUntil:"domcontentloaded"});
 const input=page.locator('textarea').last();
 test.skip(await page.locator('[class*="paywall"]').isVisible(), "Group-chat subscription needed to test composer");
 await expect(input).toBeVisible();
 const font=await input.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
 expect(font).toBeGreaterThanOrEqual(16);
});
