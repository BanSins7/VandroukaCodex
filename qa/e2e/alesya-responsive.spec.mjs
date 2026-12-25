import { test, expect } from "./support.mjs";

const email=process.env.QA_ORGANIZER_EMAIL;
const password=process.env.QA_ORGANIZER_PASSWORD;
const tripId=process.env.QA_RESPONSIVE_TRIP_ID;
const sizes=[320,360,390,600,768,820,1024,1025];
async function login(page){
 await page.goto("/ru/auth",{waitUntil:"domcontentloaded"});
 await page.getByRole("button",{name:"Принять",exact:true}).click({timeout:2000}).catch(()=>{});
 await page.getByLabel("Электронная почта",{exact:true}).fill(email);
 await page.getByLabel("Пароль",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await page.waitForURL(/\/ru\/(dashboard|onboarding|register)/,{timeout:20000});
}
async function noPageOverflow(page){
 return page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
}
for(const width of sizes){
 test("trip assistant or paywall fits "+width+"px",async({page})=>{
  test.skip(!email||!password||!tripId,"Disposable QA account/trip required");
  await page.setViewportSize({width,height:844});
  await login(page);
  const response=await page.goto(`/ru/dashboard/trip/${encodeURIComponent(tripId)}/assistant`,{waitUntil:"domcontentloaded"});
  expect(response?.status()??200).toBeLessThan(400);
  await expect(page.locator("body")).not.toBeEmpty();
  const assistant=page.locator("aside#trip-alesya-panel");
  const paywall=page.locator('[class*="TripAlesyaAssistant_paywallCard"]');
  await expect(assistant.or(paywall).first()).toBeVisible({timeout:20000});
  expect.soft(await noPageOverflow(page)).toBeLessThanOrEqual(2);
  if(await assistant.isVisible()){
   await expect(assistant).toHaveAttribute("role","region");
   const messages=assistant.getByRole("log");
   await expect(messages).toBeVisible();
   const input=assistant.locator('input[type="text"]');
   await expect(input).toBeVisible();
   expect(await input.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(width<=1024?16:14);
   const send=assistant.getByRole("button",{name:/отправить|send/i});
   await expect(send).toBeVisible();
   // The button grows to its size while the panel opens.
   if(width<=1024)await expect.poll(()=>send.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  }
 });
}
for(const locale of ["ru","en","be","zh"]){
 test("localized assistant remains within phone viewport: "+locale,async({page})=>{
  test.skip(!email||!password||!tripId,"Disposable QA account/trip required");
  await page.setViewportSize({width:360,height:780});
  await login(page);
  await page.goto(`/${locale}/dashboard/trip/${encodeURIComponent(tripId)}/assistant`,{waitUntil:"domcontentloaded"});
  await expect(page.locator("body")).not.toBeEmpty();
  expect.soft(await noPageOverflow(page)).toBeLessThanOrEqual(2);
 });
}
test("embedded AI assistant text input accepts long draft without page-wide overflow",async({page})=>{
 test.skip(!email||!password||!tripId,"Disposable QA account/trip required");
 await page.setViewportSize({width:320,height:640});
 await login(page);
 await page.goto(`/ru/dashboard/trip/${encodeURIComponent(tripId)}/assistant`,{waitUntil:"domcontentloaded"});
 const assistant=page.locator("aside#trip-alesya-panel");
 test.skip(!(await assistant.isVisible()),"Paid AI access required");
 const input=assistant.locator('input[type="text"]');
 await input.fill("План поездки с очень длинным названием города и длинным текстом вопроса для проверки мобильной ширины");
 await expect(input).toHaveValue(/План поездки/);
 expect(await noPageOverflow(page)).toBeLessThanOrEqual(2);
});
