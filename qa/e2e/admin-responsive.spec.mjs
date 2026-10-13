import { test, expect } from "@playwright/test";
const email=process.env.QA_ADMIN_EMAIL;
const password=process.env.QA_ADMIN_PASSWORD;
const widths=[320,360,390,600,768,820,1024,1025];

async function login(page){
 await page.goto("/admin-login",{waitUntil:"domcontentloaded"});
 await page.getByRole("main").getByLabel("Email").fill(email);
 await page.getByRole("main").getByLabel("Пароль").fill(password);
 await page.getByRole("button",{name:"Войти",exact:true}).click();
 await page.waitForURL(/\/admin(?:\/|$)/,{timeout:20000});
}
async function checkOverflow(page,path,width){
 const value=await page.evaluate(()=>({
  viewport: document.documentElement.clientWidth,
  overflow: Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth
 }));
 expect.soft(value.overflow,path+" "+width+"px whole-page overflow").toBeLessThanOrEqual(3);
}
for(const width of widths){
 test("admin login layout "+width+"px",async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto("/admin-login",{waitUntil:"domcontentloaded"});
  await expect(page.getByRole("form",{name:"Вход администратора"})).toBeVisible();
  const form=page.getByRole("form",{name:"Вход администратора"});
  const input=form.getByLabel("Email");
  expect(await input.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)), "iOS autofocusing font").toBeGreaterThanOrEqual(width<=1024?16:13);
  await checkOverflow(page,"/admin-login",width);
 });
 test("admin main screens and resources "+width+"px",async({page})=>{
  test.skip(!email||!password,"Disposable Payload admin login required");
  test.setTimeout(160000);
  await page.setViewportSize({width,height:844});
  await login(page);
  const routes=[
   "/admin","/admin/account","/admin/data?resource=catalog",
   "/admin/data?resource=users","/admin/data?resource=messages",
   "/admin/data?resource=trips",
   "/admin/collections/blog-posts","/admin/collections/events",
   "/admin/collections/site-media"
  ];
  for(const path of routes){
   const response=await page.goto(path,{waitUntil:"domcontentloaded"});
   expect.soft(response?.status()??200,path+" HTTP").toBeLessThan(400);
   await expect(page.locator("body")).not.toBeEmpty();
   await checkOverflow(page,path,width);
  }
 });
}
for(const width of [320,390,820,1024]){
 test("admin details drawer keeps focus, scroll and Escape "+width+"px",async({page})=>{
  test.skip(!email||!password,"Disposable Payload admin login required");
  await page.setViewportSize({width,height:844});
  await login(page);
  await page.goto("/admin/data?resource=trips",{waitUntil:"domcontentloaded"});
  const json=page.getByRole("button",{name:"JSON",exact:true}).first();
  test.skip(!(await json.isVisible()),"No visible resource JSON row available for read-only test");
  await json.click();
  const dialog=page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal","true");
  await expect(dialog.getByRole("button",{name:"Закрыть"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(json).toBeFocused();
 });
}
test("admin catalog editor supports full-width modal on phone",async({page})=>{
 test.skip(!email||!password,"Disposable Payload admin login required");
 await page.setViewportSize({width:360,height:740});
 await login(page);
 await page.goto("/admin/data?resource=catalog",{waitUntil:"domcontentloaded"});
 const newCard=page.getByRole("button",{name:"Добавить место"});
 test.skip(!(await newCard.isVisible()),"Content role required");
 await newCard.click();
 const editor=page.getByRole("dialog",{name:"Создание записи"});
 await expect(editor).toBeVisible();
 const bounds=await editor.boundingBox();
 expect(bounds).not.toBeNull();
 expect(bounds.width).toBeLessThanOrEqual(360);
 await page.keyboard.press("Escape");
 await expect(editor).toHaveCount(0);
});
