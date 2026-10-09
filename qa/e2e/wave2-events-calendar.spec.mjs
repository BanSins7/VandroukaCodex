import { test, expect } from '@playwright/test';

// Optional browser smoke: requires the local Next.js app in the QA environment.
test('historical annual festival shown with unconfirmed-date notice in a future year', async ({page}) => {
  await page.clock.install({time:new Date(2027,9,9,12)});
  await page.route('**/api/cms/events', async route => route.fulfill({
    status:200, contentType:'application/json', body:JSON.stringify({available:false,events:[]}),
  }));
  const response=await page.goto('/ru/events',{waitUntil:'domcontentloaded'});
  expect(response?.status()).toBeLessThan(400);
  await expect(page.getByText('Ежегодное событие · дата уточняется').first()).toBeVisible();
});
