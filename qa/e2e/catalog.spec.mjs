import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

function waitForCatalogResponse(page, expected) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith("/locations/catalog")
      && Object.entries(expected).every(([key, value]) => url.searchParams.get(key) === value)
      && response.ok();
  });
}

test("public catalog keeps provenance and collapses a broken licensed photo", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("chromium"), "catalog behavior is covered once in Chromium");
  await page.goto("/ru/catalog", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1, name: "Достопримечательности Беларуси" })).toBeVisible();
  await expect(page.locator("article").first()).toBeVisible();
  const searchResponse = waitForCatalogResponse(page, { q: "Мирский замок" });
  await page.getByPlaceholder("Поиск по названию, городу, области...").fill("Мирский замок");
  await searchResponse;

  const card = page.getByTestId("catalog-card-qa-poi-mir-culture");
  await expect(card).toBeVisible();
  await expect(card.getByText("QA Photographer · cc-by-4.0")).toBeVisible();
  await expect(page.getByTestId("catalog-photo-qa-poi-mir-culture")).toHaveAttribute("alt", "Мирский замок");

  await page.route("**/locations/catalog/qa-poi-mir-culture/photo.webp", (route) => route.abort());
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("article").first()).toBeVisible();
  const reloadSearchResponse = waitForCatalogResponse(page, { q: "Мирский замок" });
  await page.getByPlaceholder("Поиск по названию, городу, области...").fill("Мирский замок");
  await reloadSearchResponse;
  await expect(page.getByTestId("catalog-card-qa-poi-mir-culture")).toBeVisible();
  await expect(page.getByTestId("catalog-photo-qa-poi-mir-culture")).toHaveCount(0);
  await expect(page.getByTestId("catalog-card-qa-poi-mir-culture").getByText("Культура")).toBeVisible();
});

test("catalog filters explain unknown prices and remain accessible", async ({ page }, testInfo) => {
  await page.goto("/ru/catalog", { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/Места без подтверждённой цены показываются/)).toBeVisible();
  await expect(page.locator("article").first()).toBeVisible();
  const foodResponse = waitForCatalogResponse(page, { category: "food" });
  await page.getByRole("button", { name: "Еда" }).click();
  await foodResponse;
  await expect(page.getByRole("button", { name: "Еда" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("article").first()).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "catalog horizontal overflow").toBeLessThanOrEqual(2);

  if (testInfo.project.name.startsWith("chromium")) {
    const accessibility = await new AxeBuilder({ page }).exclude("[data-nextjs-toast]").analyze();
    expect(accessibility.violations.filter((item) => ["critical", "serious"].includes(item.impact))).toEqual([]);
  }
});
