#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-/var/www/vandrouka-git}"
SERVER_DIR="${SERVER_DIR:-/var/www/vandrouka/server}"
CLIENT_DIR="${CLIENT_DIR:-$REPO_DIR/client}"
PUBLIC_URL="${PUBLIC_URL:-https://beltripplanner.com}"

if [ "${CONFIRM_DB_BACKUP:-0}" != "1" ]; then
  echo "[official-content] REFUSED: create/verify a PostgreSQL backup first, then run with CONFIRM_DB_BACKUP=1."
  exit 3
fi

for dir in "$REPO_DIR" "$SERVER_DIR" "$CLIENT_DIR"; do
  if [ ! -d "$dir" ]; then
    echo "[official-content] ERROR: required directory is missing: $dir"
    exit 2
  fi
done

if [ ! -f "$REPO_DIR/data/events-2024-05-05.json" ]; then
  echo "[official-content] ERROR: canonical 05.05.2024 event snapshot is missing."
  exit 2
fi

echo "[official-content] 1/4 Release verified Belarus.by catalog + high-resolution photos + RAG..."
cd "$SERVER_DIR"
NODE_ENV=production npm run catalog:release:belarus-by

echo "[official-content] 2/4 Sync the 05.05.2024 source document into Payload Events..."
cd "$CLIENT_DIR"
NODE_ENV=production npm run cms:sync-events-document

echo "[official-content] 3/4 Revalidate public content cache..."
curl -fsS -X POST "http://127.0.0.1:3000/api/admin/revalidate" >/dev/null 2>&1 || true

echo "[official-content] 4/4 Public smoke checks..."
tmp_events="$(mktemp)"
trap 'rm -f "$tmp_events"' EXIT
curl -fsS "$PUBLIC_URL/api/cms/events" > "$tmp_events"
node - "$tmp_events" <<'NODE'
const fs = require('fs');
const payload = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
if (payload.available !== true || !Array.isArray(payload.events)) throw new Error('CMS events API unavailable');
const archive = payload.events.filter((e) => Number(e.sourceYear) === 2024 && e.status === 'archived');
if (archive.length < 179) throw new Error(`Expected at least 179 archived 2024 document events, got ${archive.length}`);
if (archive.some((e) => e.eventDate && !String(e.eventDate).startsWith('2024-'))) throw new Error('A 2024 source event was shifted to another year');
if (archive.some((e) => !e.image)) throw new Error('An archived event is missing an image');
console.log(`[official-content] CMS events OK: ${archive.length} archived source events`);
NODE

tmp_catalog_dir="$(mktemp -d)"
trap 'rm -f "$tmp_events"; rm -rf "$tmp_catalog_dir"' EXIT

curl -fsS "$PUBLIC_URL/api/locations/catalog?theme=unesco-world-heritage&withPhoto=1&limit=3" > "$tmp_catalog_dir/unesco.json"
curl -fsS "$PUBLIC_URL/api/locations/catalog?theme=unesco-tentative&withPhoto=1&q=%D0%97%D0%B4%D0%B8%D1%82%D0%BE%D0%B2%D0%BE&limit=3" > "$tmp_catalog_dir/tentative-zditovo.json"
curl -fsS "$PUBLIC_URL/api/locations/catalog?theme=unesco-intangible&withPhoto=1&limit=4" > "$tmp_catalog_dir/intangible.json"
curl -fsS "$PUBLIC_URL/api/locations/catalog?theme=eco-tourism&withPhoto=1&limit=3" > "$tmp_catalog_dir/eco.json"
curl -fsS "$PUBLIC_URL/api/locations/catalog?theme=national-park&withPhoto=1&limit=4" > "$tmp_catalog_dir/national-parks.json"
curl -fsS "$PUBLIC_URL/api/locations/catalog?theme=nature-reserve&withPhoto=1&limit=2" > "$tmp_catalog_dir/nature-reserve.json"
curl -fsS "$PUBLIC_URL/api/locations/catalog?theme=ethno-tourism&withPhoto=1&q=%D0%90%D0%BB%D0%B5%D0%BA%D1%81%D0%B0%D0%BD%D0%B4%D1%80%D0%B8%D1%8F&limit=3" > "$tmp_catalog_dir/alexandria.json"
node - "$tmp_catalog_dir" <<'NODE'
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'));
const assertItems = (name, min = 1) => {
  const payload = read(name);
  if (!Array.isArray(payload.items) || payload.items.length < min) {
    throw new Error(`${name}: expected at least ${min} public catalog item(s)`);
  }
  for (const item of payload.items) {
    if (!item.id || !item.name || !Array.isArray(item.coordinates) || item.coordinates.length !== 2) {
      throw new Error(`${name}: public card is missing id/name/coordinates`);
    }
    if (!item.image || item.hasStoredPhoto !== true) {
      throw new Error(`${name}: public card is missing a rights-approved stored photo`);
    }
    const [lat, lng] = item.coordinates.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 51 || lat > 57 || lng < 23 || lng > 33) {
      throw new Error(`${name}: invalid Belarus coordinates for ${item.id}`);
    }
  }
  return payload.items;
};
assertItems('unesco');
const tentativeZditovo = assertItems('tentative-zditovo');
const zditovo = tentativeZditovo.find((item) => /здит|никит/i.test(String(item.name))) || tentativeZditovo[0];
if (zditovo.unescoStatus !== 'tentative') throw new Error('Zditovo card is missing UNESCO Tentative status');
const intangible = assertItems('intangible', 4);
if (intangible.some((item) => item.unescoStatus !== 'intangible')) throw new Error('UNESCO Intangible filter returned a non-intangible card');
assertItems('eco');
assertItems('national-parks', 4);
assertItems('nature-reserve');
const alexandria = assertItems('alexandria');
const match = alexandria.find((item) => String(item.name).toLowerCase().includes('александр')) || alexandria[0];
const tags = Array.isArray(match.themeTags) ? match.themeTags : [];
if (!tags.includes('ethno-tourism') || !tags.includes('event-tourism')) {
  throw new Error('Alexandria public card is missing ethno-tourism/event-tourism tags');
}
console.log(`[official-content] Catalog smoke OK: UNESCO=${read('unesco').items.length}, Tentative-Zditovo=${zditovo.id}, Intangible=${intangible.length}, NationalParks=${read('national-parks').items.length}, Reserve=${read('nature-reserve').items.length}, Alexandria=${match.id}`);
NODE

first_photo_path="$(node - "$tmp_catalog_dir/unesco.json" <<'NODE'
const fs = require('fs');
const payload = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
process.stdout.write(payload.items?.[0]?.image || '');
NODE
)"
if [ -z "$first_photo_path" ]; then
  echo "[official-content] ERROR: UNESCO smoke card has no photo path"
  exit 5
fi
curl -fsSI "${PUBLIC_URL%/}${first_photo_path}" | grep -qi '^content-type: image/webp' || {
  echo "[official-content] ERROR: public catalog photo route is not serving WebP"
  exit 5
}

echo "[official-content] READY: strict release gates passed."
