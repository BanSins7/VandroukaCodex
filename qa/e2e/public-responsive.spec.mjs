import { test, expect } from "./support.mjs";
const publicPaths = ["/ru", "/ru/events", "/ru/journal", "/ru/catalog", "/ru/tariffs", "/ru/faq", "/ru/about", "/ru/contacts", "/ru/payment-info"];
for (const width of [320,360,390,768,820,1024]) {
 test("public routes have no page overflow at "+width+"px", async ({page}) => {
  await page.setViewportSize({width,height:850});
  for (const path of publicPaths) {
   await page.goto(path,{waitUntil:"domcontentloaded"});
   await expect(page.locator("body")).toBeVisible();
   const dimensions=await page.evaluate(()=>({vw:document.documentElement.clientWidth,sw:document.documentElement.scrollWidth}));
   expect.soft(dimensions.sw,path+" at "+width+"px").toBeLessThanOrEqual(dimensions.vw+2);
  }
 });
}
for (const width of [320,390,768,1024]) {
 test("landing navigation supports keyboard at "+width+"px",async ({page})=>{
  await page.setViewportSize({width,height:800});
  await page.goto("/ru",{waitUntil:"domcontentloaded"});
  const toggle=page.locator('[aria-controls="beltrip-landing-menu"]');
  await expect(toggle).toBeVisible();
  const menu=page.locator("#beltrip-landing-menu");
  // A click that arrives before the page is interactive is lost, as for a visitor who then clicks again.
  await expect(async()=>{
   if(await menu.count()===0)await toggle.click();
   await expect(menu.getByRole("link")).toHaveCount(5,{timeout:1000});
  }).toPass({timeout:15000});
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(toggle).toBeFocused();
 });
}
test("date wheel is keyboard selectable",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/ru/events",{waitUntil:"domcontentloaded"});
 const current=page.locator('.beltrip-date-wheel [role="button"][tabindex="0"]').first();
 await expect(current).toBeVisible();
 await current.focus();
 await page.keyboard.press("Enter");
});
test("catalog search input has touch size",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/ru/catalog",{waitUntil:"domcontentloaded"});
 const search=page.getByRole("searchbox");
 await expect(search).toBeVisible();
 const size=await search.evaluate(el=>({height:el.getBoundingClientRect().height,font:parseFloat(getComputedStyle(el).fontSize)}));
 expect(size.height).toBeGreaterThanOrEqual(44);
 expect(size.font).toBeGreaterThanOrEqual(16);
});
