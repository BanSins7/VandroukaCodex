import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  catalogContentIsPublic,
  isAllowedPhotoLicense,
  isBelarusCoordinate,
  isPhotoPublishable,
  isPublicIpAddress,
  normalizeCatalogCategory,
  parseCatalogPriceQuery,
  publicRating,
  validatePublicRemoteUrl,
} from "../src/catalog/contracts.js";

const categories = new Map<string, string>([
  ["culture", "culture"],
  ["museum", "culture"],
  ["food", "food"],
  ["restaurant", "food"],
  ["nature", "nature"],
  ["active-recreation", "entertainment"],
  ["entertainment", "entertainment"],
  ["zoo", "entertainment"],
]);

for (const [input, expected] of categories) {
  assert.equal(normalizeCatalogCategory(input), expected, `${input} category mapping`);
}

assert.equal(catalogContentIsPublic({ isActive: true, contentStatus: "published" }), true);
for (const contentStatus of ["draft", "pending", "rejected", "archived"] as const) {
  assert.equal(catalogContentIsPublic({ isActive: true, contentStatus }), false, contentStatus);
}
assert.equal(catalogContentIsPublic({ isActive: false, contentStatus: "published" }), false);

assert.deepEqual(parseCatalogPriceQuery({ minPrice: "10", maxPrice: "25" }), {
  minPrice: 10,
  maxPrice: 25,
  unknownPrice: "include",
});
assert.deepEqual(parseCatalogPriceQuery({ unknownPrice: "only" }), {
  minPrice: null,
  maxPrice: null,
  unknownPrice: "only",
});
assert.throws(() => parseCatalogPriceQuery({ minPrice: "30", maxPrice: "20" }));
assert.throws(() => parseCatalogPriceQuery({ minPrice: "-1" }));
assert.throws(() => parseCatalogPriceQuery({ unknownPrice: "secret" }));

assert.equal(
  publicRating({ value: 4.8, sourceUrl: "https://example.org/place", scale: 5, count: 14 }),
  4.8,
);
assert.equal(publicRating({ value: 4.8, sourceUrl: null, scale: 5, count: 14 }), null);
assert.equal(publicRating({ value: 4.8, sourceUrl: "https://example.org/place", scale: null, count: 14 }), null);
assert.equal(publicRating({ value: 4.8, sourceUrl: "https://example.org/place", scale: 5, count: 0 }), null);
assert.equal(publicRating({ value: 6, sourceUrl: "https://example.org/place", scale: 5, count: 14 }), null);
assert.equal(publicRating({ value: 4.8, sourceUrl: "javascript:alert(1)", scale: 5, count: 14 }), null);

assert.equal(isAllowedPhotoLicense("CC-BY-4.0"), true);
assert.equal(isAllowedPhotoLicense("CC BY-SA 4.0"), true);
assert.equal(isAllowedPhotoLicense("public-domain"), true);
assert.equal(isAllowedPhotoLicense("unknown"), false);
assert.equal(
  isPhotoPublishable({
    approved: true,
    attribution: "Photographer",
    licenseCode: "CC-BY-4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    verifiedAt: new Date("2026-07-31T00:00:00Z"),
  }),
  true,
);
assert.equal(
  isPhotoPublishable({
    approved: true,
    attribution: "",
    licenseCode: "CC-BY-4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    verifiedAt: new Date("2026-07-31T00:00:00Z"),
  }),
  false,
);
assert.equal(
  isPhotoPublishable({
    approved: true,
    attribution: "Photographer",
    licenseCode: "CC-BY-4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    verifiedAt: "not-a-date",
  }),
  false,
);

for (const address of [
  "127.0.0.1",
  "10.0.0.1",
  "172.16.0.1",
  "192.168.1.1",
  "169.254.1.1",
  "0.0.0.0",
  "::1",
  "fc00::1",
  "fe80::1",
  "2001:db8::1",
  "::ffff:7f00:1",
]) {
  assert.equal(isPublicIpAddress(address), false, `${address} must be blocked`);
}
assert.equal(isPublicIpAddress("8.8.8.8"), true);
assert.equal(isPublicIpAddress("2606:4700:4700::1111"), true);

for (const unsafe of [
  "data:image/png;base64,AAAA",
  "file:///etc/passwd",
  "http://127.0.0.1/image.jpg",
  "http://localhost/image.jpg",
  "http://user:pass@example.com/image.jpg",
  "https://[::1]/image.jpg",
]) {
  assert.throws(() => validatePublicRemoteUrl(unsafe), unsafe);
}
assert.equal(validatePublicRemoteUrl("https://commons.wikimedia.org/example.jpg").hostname, "commons.wikimedia.org");
assert.equal(isBelarusCoordinate(53.9, 27.56), true);
assert.equal(isBelarusCoordinate(55.75, 37.61), false);
assert.equal(isBelarusCoordinate(0, 0), false);

const seedSource = readFileSync(resolve("src/seeds/locationCatalog.ts"), "utf8");
assert.match(seedSource, /Only retire the explicitly known demo slugs/, "seed must document bounded retirement");
assert.doesNotMatch(seedSource, /WHERE\s+NOT\s*\(id\s*=\s*ANY/i, "seed must not deactivate unrelated rows");
assert.match(seedSource, /WHEN location_catalog\.photo_approved/, "seed reruns must preserve approved photo provenance");

const ragIndexer = readFileSync(resolve("src/rag/indexer.ts"), "utf8");
assert.match(ragIndexer, /content_status = 'published'/, "RAG must index published catalog rows only");
assert.doesNotMatch(ragIndexer, /supplier_email|contact_email|source_reference/, "RAG content must not include supplier/internal references");

const photoImporter = readFileSync(resolve("src/catalog/photos.ts"), "utf8");
assert.match(photoImporter, /hostname: resolved\.address/, "photo downloads must connect to the validated DNS address");
assert.match(photoImporter, /MAX_SOURCE_BYTES = 10 \* 1024 \* 1024/, "photo downloads must keep a bounded body size");
assert.match(photoImporter, /Image provider timeout/, "photo downloads must expose timeout degradation");
assert.match(photoImporter, /Image response is empty/, "empty photo providers must fail closed");
assert.match(photoImporter, /MAX_REDIRECTS = 4/, "photo downloads must bound redirects");

console.log("Catalog contracts: all assertions passed");
