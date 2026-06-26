/**
 * Third-pass: targeted Commons searches for attractions that still have wrong images.
 * Uses very specific Russian/Belarusian search terms and filters out non-photographic results.
 *
 * Run: npx tsx scripts/search-commons-third-pass.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import fs from "fs";

const UA = "VandroukaBot/1.0 (vandrouka.by image research; contact@vandrouka.by)";
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// Attractions needing targeted fix, with specific search queries
const TARGETS = {
  "murovanka-church": ["Мурованка", "Murovanka church", "Мураванках царква"],
  "soligorsk-heaps": ["Солигорск террикон", "Soligorsk terricone", "Салігорск тэрыкон", "Солигорск отвал"],
  "brest-saved-art-museum": ["Брест музей спасённых", "Brest museum rescued values", "Брэст музей выратаваных каштоўнасцяў"],
  "kobrin-victory-park": ["Кобрин Суворов музей", "Kobrin Suvorov museum", "Кобрин парк Перамога"],
  "vetka-museum": ["Ветка музей ікона", "Vetka museum icon", "Ветка музей старообрядческий"],
  "rechitsa-embankment": ["Речица набережная Днепр", "Rechitsa embankment", "Рэчыца набярэжная"],
  "turov-church-ruins": ["Туров руины собора кресты", "Turov cathedral ruins crosses", "Туров замчище"],
  "mogilev-town-hall": ["Могилёв ратуша здание", "Mogilev town hall building", "Магілёў ратуша"],
  "mogilev-ethnographic-museum": ["Могилёвский областной краеведческий музей", "Mogilev regional museum", "Магілёўскі абласны краязнаўчы музей"],
  "turov-meadows": ["Туров луга Припять", "Turov meadows Pripyat floodplain", "Туравы лугі"],
  "mstislavl-castle-hill": ["Мстиславль замковая гора", "Mstislavl castle hill", "Мсціслаў замкавая гара"],
  "gomel-youth-park": ["Гомель парк аттракционы", "Gomel park amusement", "Гомель парк моладзевы"],
  "slutsk-fortress-remnants": ["Слуцк пояс музей", "Slutsk belt museum craft", "Слуцкі пояс рамёствы"],
  "ushachi-lakes": ["Ушачи озеро", "Ushachi lake", "Ушачы возера"],
  "orsha-town-hall": ["Орша ратуша здание", "Orsha town hall", "Орша магистрат"],
  "ivyanets-museum": ["Ивенец музей", "Ivenets museum", "Івянец музей рамёстваў"],
  "ivanovo-folk-museum": ["Иваново музей народного искусства Брест", "Ivanava folk art museum", "Іванава музей"],
  "slonim-art-museum": ["Слоним музей здания", "Slonim museum building", "Слонім музэй"],
  "gorodok-water-tower": ["Городок водонапорная башня Беларусь", "Haradok water tower Belarus", "Гарадок вежа Беларусь"],
  "beshenkovichi-estate": ["Бешенковичи усадьба", "Beshenkovichi estate", "Бешанковічы сядзіба"],
  "luninets-church": ["Лунинец церковь крест", "Luninets church", "Лунінец царква крыж"],
  "dobrush-paper-mill": ["Добруш бумажная фабрика здание", "Dobrush paper mill building", "Добруш папяровая фабрыка"],
  "loyev-museum": ["Лоев музей битва Днепр", "Loyev museum battle Dnieper", "Лоеў музей"],
  "rogachev-mound": ["Рогачёв Курган Славы", "Rogachev Mound Glory", "Рагачоў Курган Славы"],
  "sporovsky-reserve": ["Спорово луга", "Sporovo meadow", "Спарова лугі"],
  "stolin-embankment": ["Столин набережная Горынь", "Stolin embankment Horyn", "Столін набярэжная"],
  "nesvizh-castle": ["Несвижский замок exterior", "Nesvizh Castle facade", "Нясвіжскі замак знадворку"],
  "belovezhskaya-pushcha": ["Беловежская пуща лес Беларусь", "Belovezhskaya Pushcha forest Belarus", "Белавежская пушча лес"],
  "augustow-canal-locks": ["Августовский канал шлюз Беларусь", "Augustow canal lock Belarus", "Аўгустоўскі канал шлюз Беларусь"],
};

async function searchCommons(query, limit = 15) {
  const params = new URLSearchParams({
    action: "query", format: "json", origin: "*",
    list: "search", srsearch: query, srnamespace: "6", srlimit: String(limit),
  });
  const url = `https://commons.wikimedia.org/w/api.php?${params}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.query?.search ?? []).map(r => r.title.replace(/^File:/, ""));
  } catch { return []; }
}

async function getImageInfo(filename) {
  const params = new URLSearchParams({
    action: "query", format: "json", origin: "*",
    titles: `File:${filename}`,
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "800",
  });
  const url = `https://commons.wikimedia.org/w/api.php?${params}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data.query?.pages ?? {};
    const page = pages[Object.keys(pages)[0]];
    if (page?.missing !== undefined) return null;
    const ii = page.imageinfo?.[0];
    if (!ii || !ii.mime?.startsWith("image/") || ii.mime === "image/svg+xml") return null;
    const meta = ii.extmetadata ?? {};
    return {
      title: page.title, url: ii.url, thumbUrl: ii.thumburl,
      width: ii.width, height: ii.height, mime: ii.mime,
      desc: meta.ImageDescription?.value?.replace(/<[^>]*>/g, "").slice(0, 300) ?? "",
      license: meta.LicenseShortName?.value?.replace(/<[^>]*>/g, "") ?? "",
      author: meta.Artist?.value?.replace(/<[^>]*>/g, "").trim().slice(0, 100) ?? "",
    };
  } catch { return null; }
}

function isBadMatch(title, desc) {
  const t = (title + " " + desc).toLowerCase();
  const bad = ["stamp", "coin", "марк", "монет", "emblem", "logo", "герб", "coat of arms",
    "портрет", "portrait", "подпись", "signature", "карта", "map", "схем",
    "план ", "plan of", "фрагмент", "detail", "interior", "унутры", "внутри"];
  return bad.some(b => t.includes(b));
}

const results = [];
const stillFailed = [];

for (const [id, queries] of Object.entries(TARGETS)) {
  const a = TOP_BELARUS_ATTRACTIONS.find(x => x.id === id);
  process.stdout.write(`[${id}] ${a.name}... `);

  let best = null;
  const tried = new Set();

  for (const q of queries) {
    const files = await searchCommons(q, 15);
    await sleep(200);
    for (const f of files) {
      if (tried.has(f)) continue;
      tried.add(f);
      const info = await getImageInfo(f);
      await sleep(120);
      if (!info || info.width < 400) continue;
      if (isBadMatch(info.title, info.desc)) continue;

      // Score: prefer files with city name in title/desc
      let score = 0;
      const tl = info.title.toLowerCase();
      const dl = info.desc.toLowerCase();
      const cityL = a.city.toLowerCase();
      const nameL = a.name.toLowerCase();

      if (tl.includes(cityL)) score += 5;
      if (dl.includes(cityL)) score += 3;
      for (const w of a.nameEn.split(/[\s,()-]+/).filter(w => w.length > 3)) {
        if (tl.includes(w.toLowerCase())) score += 2;
        if (dl.includes(w.toLowerCase())) score += 1;
      }
      if (info.width >= 1000) score += 2;
      if (info.width >= 2000) score += 1;

      if (score > (best?.score ?? -1)) {
        best = { ...info, score };
      }
    }
    if (best?.score >= 7) break;
  }

  if (best && best.score >= 2) {
    results.push({
      id, name: a.name, city: a.city, region: a.region, category: a.category,
      newTitle: best.title, newUrl: best.url, width: best.width, height: best.height,
      score: best.score, desc: best.desc, license: best.license, author: best.author,
      source: "commons-targeted",
    });
    console.log(`FOUND (score=${best.score}): ${best.title}`);
  } else {
    stillFailed.push({ id, name: a.name, city: a.city, bestScore: best?.score ?? -1 });
    console.log(`FAILED (best=${best?.score ?? -1})`);
  }
}

console.log(`\n════════════════════════════════════════`);
console.log(`Found: ${results.length}/${Object.keys(TARGETS).length}`);
console.log(`Still failed: ${stillFailed.length}`);

const output = { results, stillFailed, generatedAt: new Date().toISOString() };
fs.writeFileSync("scripts/commons-third-pass-results.json", JSON.stringify(output, null, 2));
console.log(`Saved to scripts/commons-third-pass-results.json`);

if (stillFailed.length > 0) {
  console.log("\nSTILL FAILED:");
  for (const f of stillFailed) console.log(`  [${f.id}] ${f.name} (${f.city})`);
}
