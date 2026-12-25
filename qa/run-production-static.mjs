/**
 * Release gate. The production deploy runner starts this file from the root of the new release
 * after the builds and before migrations, so it stays offline: no network, no database.
 * It checks facts about the release itself. Behaviour is covered by the test suites (docs/testing.md).
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = (name) => path.join(root, name);
const read = (name) => fs.readFileSync(file(name), "utf8");

const checks = {
  "files used by the deploy runner exist"() {
    for (const name of ["deploy.sh", "server/scripts/preflightCatalogTranslations2365.mjs"]) {
      assert.ok(fs.existsSync(file(name)), `missing ${name}`);
    }
    const scripts = {
      server: ["type-check", "build", "backup:db", "migrate", "catalog:release:customer137-v3:status"],
      client: [
        "type-check", "payload:prepare-production", "payload:migrate", "payload:verify-schema",
        "admin:migrate-content", "admin:sync-site-content", "cms:sync-events-document",
      ],
    };
    for (const [project, names] of Object.entries(scripts)) {
      const declared = JSON.parse(read(`${project}/package.json`)).scripts;
      for (const name of names) {
        assert.ok(declared[name], `${project}/package.json has no script ${name}`);
        const source = declared[name].match(/\S+\.(?:ts|mjs)\b/)?.[0];
        if (source) assert.ok(fs.existsSync(file(`${project}/${source}`)), `missing ${project}/${source}`);
      }
    }
  },

  "shell scripts have valid syntax"() {
    const bash = spawnSync("bash", ["--version"]);
    if (bash.error) return "skipped, bash is not installed";
    for (const name of ["deploy.sh", ...fs.readdirSync(file("scripts")).filter((entry) => entry.endsWith(".sh")).map((entry) => `scripts/${entry}`)]) {
      const result = spawnSync("bash", ["-n", name], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, `${name}: ${result.stderr}`);
    }
  },

  "SQL migrations are named and numbered in order"() {
    const names = fs.readdirSync(file("server/migrations")).filter((name) => name.endsWith(".sql"));
    const numbers = new Map();
    for (const name of names) {
      assert.match(name, /^\d{3}_[a-z0-9_]+\.sql$/, `unexpected migration name ${name}`);
      assert.ok(read(`server/migrations/${name}`).trim(), `${name} is empty`);
      const number = name.slice(0, 3);
      numbers.set(number, [...(numbers.get(number) ?? []), name]);
    }
    // 015 and 022 were released twice before numbers had to be unique. They stay as applied.
    const repeated = [...numbers].filter(([number, list]) => list.length > 1 && !["015", "022"].includes(number));
    assert.deepEqual(repeated, [], "two migrations share a number");
    return `${names.length} migrations`;
  },

  "every CMS migration is registered"() {
    const directory = "client/src/payload/migrations";
    const index = read(`${directory}/index.ts`);
    const registered = new Set([...index.matchAll(/name:\s*['"]([^'"]+)['"]/g)].map((match) => match[1]));
    const names = fs.readdirSync(file(directory)).filter((name) => /^\d{8}_.*\.ts$/.test(name)).map((name) => name.slice(0, -3));
    assert.deepEqual([...registered].sort(), names.sort());
    return `${names.length} migrations`;
  },

  "place translations are the approved set"() {
    const sql = read("server/migrations/095_catalog_translations_001_2365.sql");
    const payload = sql.match(/\$BELTRIP2365PAYLOAD\$([\s\S]*?)\$BELTRIP2365PAYLOAD\$/)?.[1];
    assert.ok(payload, "the translation payload is missing");
    assert.equal(
      crypto.createHash("sha256").update(payload).digest("hex"),
      "ddd9def69e18d8d889511884f6c0dfd18c02ab940cad67a437c51e436f5179d1",
    );
    const rows = JSON.parse(payload);
    assert.equal(rows.length, 2365);
    assert.equal(new Set(rows.map((row) => row.id)).size, rows.length, "a place is translated twice");
    const fields = ["name_be", "description_be", "name_en", "description_en", "name_zh", "description_zh"];
    for (const row of rows) for (const field of fields) assert.ok(row[field]?.trim(), `${row.id} has no ${field}`);
    return `${rows.length} places`;
  },

  "the event source is the approved document"() {
    const source = JSON.parse(read("data/events-2024-05-05.json"));
    assert.equal(source.sourceSha256, "e3ecef7f3e09c9ffaf72d5fde5a535e5be4aa60bf87898ecd1ea1568c55c6ff0");
    assert.equal(source.generatedEventCount, 179);
    assert.equal(source.events.length, 179);
    assert.ok(source.events.every((event) => Number(event.sourceYear) === 2024), "an event has another source year");
    return `${source.events.length} events`;
  },

  "interface texts exist in every language"() {
    const result = spawnSync(process.execPath, ["scripts/check-i18n.mjs"], { cwd: file("client"), encoding: "utf8" });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  },
};

let failed = 0;
for (const [name, check] of Object.entries(checks)) {
  try {
    const detail = check();
    console.log(`PASS ${name}${detail ? ` (${detail})` : ""}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}\n${error instanceof Error ? error.message : error}`);
  }
}
if (failed) {
  console.error(`Release gate failed: ${failed} of ${Object.keys(checks).length}`);
  process.exit(1);
}
console.log(`Release gate passed: ${Object.keys(checks).length} checks`);
