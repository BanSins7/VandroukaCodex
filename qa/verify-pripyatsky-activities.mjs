import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const types = read("client/src/types/tripLocationsCatalog.ts");
const view = read("client/src/components/trip-workspace/TripLocationsView.tsx");
const server = read("server/src/trips/routes/locations.ts");
const catalogPhoto = read("client/src/lib/catalogPhoto.ts");
const migration = read("server/migrations/091_pripyatsky_national_park.sql");

const checks = [];
function check(name, ok) {
  if (!ok) {
    console.error(`FAIL ${name}`);
    process.exitCode = 1;
  } else {
    checks.push(name);
    console.log(`PASS ${name}`);
  }
}

check(
  "Pripyatsky image is bundled locally",
  fs.existsSync("client/public/catalog-static/pripyatsky-national-park.jpg"),
);
check(
  "Pripyatsky migration uses supplied coordinates",
  migration.includes("52.116184,28.159166"),
);
check(
  "Pripyatsky is a normal published nature catalog row",
  migration.includes("'pripyatsky-national-park'")
    && migration.includes("'nature'")
    && migration.includes("'published'"),
);
check(
  "Pripyatsky has Alesya retrieval enabled",
  migration.includes("alesya_enabled=true"),
);
check(
  "Activities is a dedicated client category",
  types.includes('"activities"')
    && types.includes('tripWorkspace.cards.activities'),
);
check(
  "static catalog images can appear in the list",
  view.includes("Boolean(place.image)") && !view.includes("place.image && place.photo"),
);
check(
  "server has dedicated activity include predicate",
  server.includes("ACTIVITY_INCLUDE_SQL")
    && server.includes('category === "activities"'),
);
check(
  "activity filter excludes graves and burials",
  server.includes("могил")
    && server.includes("захорон")
    && server.includes("кладбищ"),
);
check(
  "activity filter does not blanket-ban all military-history activity",
  !server.includes("!~ '(военн|"),
);
check(
  "static project catalog image satisfies withPhoto list mode",
  server.includes("STATIC_INTERNAL_CATALOG_IMAGE_SQL")
    && server.includes("OR ${STATIC_INTERNAL_CATALOG_IMAGE_SQL}"),
);
check(
  "client renders safe project static catalog images",
  catalogPhoto.includes("SAFE_STATIC_CATALOG_IMAGE")
    && catalogPhoto.includes("catalog-static|events-all")
    && catalogPhoto.includes("return image"),
);

check(
  "calendar synthetic rows remain hidden from normal locations",
  server.includes("HIDDEN_CALENDAR_EVENT_SQL"),
);

if (process.exitCode) process.exit(process.exitCode);
console.log(`Pripyatsky/activities part 3 QA passed: ${checks.length}/${checks.length}`);
