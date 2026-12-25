import { test, expect } from "./support.mjs";

const widths = [320, 360, 390, 600, 768, 820, 1024];
const routes = ["/ru/auth", "/ru/register", "/ru/reset-password?token=fake-mobile-qa-token", "/ru/verify-email", "/ru/planner"];
async function dismissCookies(page) {
 await page.getByRole("button", { name: "Принять", exact: true }).click({timeout:1500}).catch(()=>{});
}
async function overflow(page) {
 return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const width of widths) {
 test("auth, recovery, registration and guest planner at "+width+"px",async ({page})=>{
  await page.setViewportSize({width,height:844});
  for (const route of routes) {
   const response=await page.goto(route,{waitUntil:"domcontentloaded"});
   expect(response?.status() ?? 200,route).toBeLessThan(400);
   await dismissCookies(page);
   await expect(page.locator("body")).not.toBeEmpty();
   expect.soft(await overflow(page), route+" global horizontal scroll").toBeLessThanOrEqual(2);
  }
 });
}
for (const width of [320,390,768,820]) {
 test("auth input can be focused without iOS text zoom at "+width+"px",async ({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto("/ru/auth",{waitUntil:"domcontentloaded"});
  await dismissCookies(page);
  const email=page.getByLabel("Электронная почта",{exact:true}).first();
  await expect(email).toBeVisible();
  await email.focus();
  const font=await email.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  expect(font).toBeGreaterThanOrEqual(16);
  await email.fill("qa-responsive@example.com");
  await expect(email).toHaveValue("qa-responsive@example.com");
 });
 test("guest planner stepper has readable columns at "+width+"px",async ({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto("/ru/planner",{waitUntil:"domcontentloaded"});
  await dismissCookies(page);
  const planner=page.getByTestId("guest-planner");
  await expect(planner).toBeVisible();
  const stepper=planner.getByRole("navigation");
  await expect(stepper.locator("button")).toHaveCount(4);
  const columns=await stepper.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(width<=600?2:4);
  const first=stepper.locator("button").first();
  await expect(first).toHaveAttribute("aria-current","step");
  const height=await first.evaluate(el=>el.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(44);
 });
}

for (const locale of ["ru","en","be","zh"]) {
 test("registration and OTP translate without overflowing in "+locale,async ({page})=>{
  await page.setViewportSize({width:360,height:800});
  await page.goto("/"+locale+"/register",{waitUntil:"domcontentloaded"});
  await dismissCookies(page);
  expect.soft(await overflow(page)).toBeLessThanOrEqual(2);
  await page.goto("/"+locale+"/verify-email",{waitUntil:"domcontentloaded"});
  await expect(page.locator("body")).not.toBeEmpty();
  expect.soft(await overflow(page)).toBeLessThanOrEqual(2);
 });
}

test("onboarding first step can be completed on a phone",async ({page})=>{
 test.skip(!process.env.QA_ORGANIZER_EMAIL || !process.env.QA_ORGANIZER_PASSWORD, "Disposable QA account required");
 await page.setViewportSize({width:390,height:844});
 await page.goto("/ru/auth?redirect=%2Fru%2Fonboarding",{waitUntil:"domcontentloaded"});
 await dismissCookies(page);
 await page.getByLabel("Электронная почта",{exact:true}).fill(process.env.QA_ORGANIZER_EMAIL);
 await page.getByLabel("Пароль",{exact:true}).fill(process.env.QA_ORGANIZER_PASSWORD);
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await page.goto("/ru/onboarding",{waitUntil:"domcontentloaded"});
 const solo=page.getByText("Соло-поездка",{exact:true});
 await expect(solo).toBeVisible();
 await solo.click();
 await expect(page.getByText("Бюджет",{exact:true}).first()).toBeVisible();
 await expect(page.getByRole("button",{name:"Далее"})).toBeVisible();
 expect(await overflow(page)).toBeLessThanOrEqual(2);
});
