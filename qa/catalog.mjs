import { QaReport, assert, baseUrl, request } from "./lib.mjs";

const report = new QaReport("catalog");

await report.check("catalog normalized categories and bounded pagination", async () => {
  for (const category of ["culture", "food", "nature", "entertainment"]) {
    const { response, body } = await request(`/api/locations/catalog?category=${category}&limit=48&page=1`);
    assert(response.status === 200 && body?.items?.length > 0, `${category} catalog ${response.status}`);
    assert(body.items.every((item) => item.category === category), `${category} returned another group`);
    assert(body.limit <= 48, `${category} exceeded page-size limit`);
  }
});

await report.check("catalog city, price policy and stable order", async () => {
  const city = await request(`/api/locations/catalog?city=${encodeURIComponent("Минск")}&limit=48`);
  assert(city.response.status === 200 && city.body?.items?.length > 0, `city ${city.response.status}`);
  assert(city.body.items.every((item) => item.city === "Минск"), "city filter leaked another city");

  const unknown = await request("/api/locations/catalog?unknownPrice=only&limit=48");
  assert(unknown.response.status === 200 && unknown.body?.items?.length > 0, `unknown ${unknown.response.status}`);
  assert(unknown.body.pricePolicy?.unknown === "only" && unknown.body.items.every((item) => item.entryFee == null), "unknown price policy mismatch");

  const bounded = await request("/api/locations/catalog?minPrice=0&maxPrice=10&unknownPrice=exclude&limit=48");
  assert(bounded.response.status === 200 && bounded.body?.items?.length > 0, `bounded ${bounded.response.status}`);
  assert(bounded.body.items.every((item) => item.entryFee != null && item.entryFee >= 0 && item.entryFee <= 10), "price bounds mismatch");

  const invalid = await request("/api/locations/catalog?minPrice=20&maxPrice=10");
  assert(invalid.response.status === 400 && invalid.body?.error === "CATALOG_INVALID_PRICE_FILTER", `invalid price ${invalid.response.status}`);
  const first = await request("/api/locations/catalog?limit=48&page=1");
  const second = await request("/api/locations/catalog?limit=48&page=1");
  assert(JSON.stringify(first.body.items.map((item) => item.id)) === JSON.stringify(second.body.items.map((item) => item.id)), "unstable catalog order");
});

await report.check("catalog hides unpublished, unverified rating and unlicensed photo", async () => {
  for (const query of ["QA Draft hidden", "QA Foreign attraction"]) {
    const hidden = await request(`/api/locations/catalog?q=${encodeURIComponent(query)}`);
    assert(hidden.response.status === 200 && hidden.body?.items?.length === 0, `public leak ${query}`);
  }
  const cafe = await request(`/api/locations/catalog?q=${encodeURIComponent("QA Belarusian cafe")}`);
  assert(cafe.response.status === 200 && cafe.body?.items?.length === 1, `cafe ${cafe.response.status}`);
  assert(cafe.body.items[0].rating == null && cafe.body.items[0].image === "" && !cafe.body.items[0].photo, "unverified metadata leaked");
  const unlicensed = await request("/api/locations/catalog/qa-poi-naliboki-nature/photo.webp");
  assert(unlicensed.response.status === 404, `unlicensed photo ${unlicensed.response.status}`);
});

await report.check("catalog renders licensed photo provenance", async () => {
  const item = await request("/api/locations/catalog?ids=qa-poi-mir-culture");
  const place = item.body?.items?.[0];
  assert(item.response.status === 200 && place?.image?.endsWith("/photo.webp"), `licensed item ${item.response.status}`);
  assert(place.photo?.attribution === "QA Photographer" && place.photo?.license === "cc-by-4.0" && place.photo?.sourceUrl === "https://example.test/mir-source", "photo provenance missing");
  const photo = await request("/api/locations/catalog/qa-poi-mir-culture/photo.webp");
  assert(photo.response.status === 200 && photo.response.headers.get("content-type")?.startsWith("image/webp"), `licensed photo ${photo.response.status}`);
});

await report.check("catalog admin rejects anonymous mutation", async () => {
  const response = await fetch(`${baseUrl}/api/admin/content/catalog/qa-poi-mir-culture`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentStatus: "published" }),
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  assert([401, 403].includes(response.status), `anonymous admin ${response.status}`);
});

const result = await report.save();
if (result.results.some((item) => item.status === "failed")) process.exitCode = 1;
