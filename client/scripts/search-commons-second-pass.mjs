/**
 * Second-pass search for attractions that failed or got wrong matches.
 * Uses Wikipedia page images and more targeted Commons searches.
 *
 * Run: npx tsx scripts/search-commons-second-pass.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import fs from "fs";

const UA = "VandroukaBot/1.0 (vandrouka.by image research; contact@vandrouka.by)";

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// IDs that need re-searching (failed or got wrong matches)
const NEEDS_RESEARCH = new Set([
  // Failed in first pass
  "turov-meadows", "soligorsk-heaps", "brest-saved-art-museum", "kobrin-victory-park",
  "vitebsk-slavic-bazaar", "vetka-museum", "rechitsa-embankment", "turov-church-ruins",
  "mstislavl-castle-hill", "dudutki", "sporovsky-reserve", "kamenyuki-pushcha-visitor",
  "polotsk-historical-museum", "augustow-canal-locks", "gomel-youth-park",
  "slutsk-fortress-remnants", "ushachi-lakes", "rogachev-mound", "dobrush-paper-mill",
  "loyev-museum", "gorodok-water-tower", "postavy-estate", "stolin-embankment", "korman-church",
  // Wrong matches in first pass
  "synkovichi-church", "murovanka-church", "nesvizh-castle", "polotsk-sophia",
  "polotsk-spaso-efrosinievsky", "mogilev-town-hall", "mogilev-ethnographic-museum",
  "nachal-of-dnieper", "orsha-town-hall", "shklov-town-hall", "silichi-ski",
  "ivyanets-museum", "ivanovo-folk-museum", "slonim-art-museum", "beshenkovichi-estate",
  "luninets-church", "brest-fortress", "belovezhskaya-pushcha",
]);

async function getWikipediaPageImage(title, wiki = "ru") {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    titles: title,
    prop: "pageimages|extracts",
    piprop: "original|thumbnail",
    pithumbsize: "800",
    exintro: "1",
    exchars: "200",
    redirects: "1",
  });
  const url = `https://${wiki}.wikipedia.org/w/api.php?${params}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data.query?.pages ?? {};
    const page = pages[Object.keys(pages)[0]];
    if (page?.missing !== undefined) return null;
    const original = page.original;
    const thumbnail = page.thumbnail;
    if (!original && !thumbnail) return null;
    return {
      title: page.title,
      url: original?.source ?? thumbnail?.source,
      width: original?.width ?? thumbnail?.width,
      height: original?.height ?? thumbnail?.height,
      extract: page.extract?.replace(/<[^>]*>/g, "").slice(0, 200) ?? "",
    };
  } catch { return null; }
}

async function searchWikipedia(query, wiki = "ru") {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    list: "search",
    srsearch: query,
    srlimit: "3",
  });
  const url = `https://${wiki}.wikipedia.org/w/api.php?${params}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.query?.search ?? []).map(r => r.title);
  } catch { return []; }
}

async function searchCommons(query, limit = 10) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    list: "search",
    srsearch: query,
    srnamespace: "6",
    srlimit: String(limit),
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
    action: "query",
    format: "json",
    origin: "*",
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
    if (!ii) return null;
    if (!ii.mime?.startsWith("image/")) return null;
    if (ii.mime === "image/svg+xml") return null;
    const meta = ii.extmetadata ?? {};
    return {
      title: page.title,
      url: ii.url,
      thumbUrl: ii.thumburl,
      width: ii.width,
      height: ii.height,
      mime: ii.mime,
      desc: meta.ImageDescription?.value?.replace(/<[^>]*>/g, "").slice(0, 200) ?? "",
      license: meta.LicenseShortName?.value?.replace(/<[^>]*>/g, "") ?? "",
      author: meta.Artist?.value?.replace(/<[^>]*>/g, "").trim().slice(0, 100) ?? "",
    };
  } catch { return null; }
}

// Custom search terms for specific attractions
const CUSTOM_QUERIES = {
  "synkovichi-church": ["Сынковичи церковь-крепость", "Synkavichy church fortress", "Сынковичи храм"],
  "murovanka-church": ["Мурованка церковь-крепость", "Murovanka church fortress", "Мурованка храм"],
  "nesvizh-castle": ["Несвижский замок", "Nesvizh Castle exterior", "Несвижский дворец"],
  "polotsk-sophia": ["Софийский собор Полоцк", "Saint Sophia Cathedral Polotsk", "Полоцк София"],
  "polotsk-spaso-efrosinievsky": ["Спасо-Евфросиниевский монастырь Полоцк", "Euphrosyne Polotsk monastery", "Спасо-Преображенский Полоцк"],
  "mogilev-town-hall": ["Могилёв ратуша", "Mogilev town hall building", "Магілёў ратуша"],
  "mogilev-ethnographic-museum": ["Могилёв краеведческий музей", "Mogilev regional museum building", "Магілёўскі краязнаўчы музей"],
  "nachal-of-dnieper": ["исток Днепра", "source Dnieper river Belarus", "Исток Днепра Беларусь"],
  "orsha-town-hall": ["Орша ратуша", "Orsha town hall building", "Орша магистрат"],
  "shklov-town-hall": ["Шклов ратуша", "Shklov town hall", "Шклаў ратуша"],
  "silichi-ski": ["Силичи горнолыжный", "Silichi ski resort Belarus", "Сілічы"],
  "ivyanets-museum": ["Ивенец музей ремёсел", "Ivenets museum building", "Івянец музей"],
  "ivanovo-folk-museum": ["Иваново музей народного творчества Брест", "Ivanava museum", "Іванава музей"],
  "slonim-art-museum": ["Слоним музей", "Slonim museum building", "Слонім музэй"],
  "beshenkovichi-estate": ["Бешенковичи усадьба Хрептовичей", "Khreptovich estate Beshenkovichi", "Бешанковічы сядзіба"],
  "luninets-church": ["Лунинец церковь", "Luninets church", "Лунінец царква"],
  "brest-fortress": ["Брестская крепость мемориал", "Brest Fortress memorial", "Брестская крепость вход"],
  "belovezhskaya-pushcha": ["Беловежская пуща лес", "Belovezhskaya Pushcha forest", "Беловежская пуща природа"],
  "turov-meadows": ["Туров луга", "Turov meadows Pripyat", "Туров пойма"],
  "soligorsk-heaps": ["Солигорск терриконы", "Soligorsk salt heaps", "Салігорск тэрыконы"],
  "brest-saved-art-museum": ["Брест музей спасённых ценностей", "Brest museum rescued art", "Брэст музей выратаваных"],
  "kobrin-victory-park": ["Кобрин музей Суворова", "Kobrin Suvorov museum", "Кобрин парк"],
  "vitebsk-slavic-bazaar": ["Витебск летний амфитеатр", "Vitebsk summer amphitheater", "Витебск амфитеатр Славянский базар"],
  "vetka-museum": ["Ветка музей старообрядчества", "Vetka museum", "Ветка музей іконы"],
  "rechitsa-embankment": ["Речица набережная", "Rechitsa embankment Dnieper", "Рэчыца набярэжная"],
  "turov-church-ruins": ["Туров руины собора", "Turov cathedral ruins", "Туров замчище"],
  "mstislavl-castle-hill": ["Мстиславль замковая гора", "Mstislavl castle hill", "Мсціслаў замкавая гара"],
  "dudutki": ["Дудутки музей", "Dudutki museum Belarus", "Дудуткі"],
  "sporovsky-reserve": ["Споровские луга", "Sporovo meadows Belarus", "Спароўскія лугі"],
  "kamenyuki-pushcha-visitor": ["Каменюки музей природы Беловежская", "Belovezhskaya nature museum", "Каменюкі музей прыроды"],
  "polotsk-historical-museum": ["Полоцкий краеведческий музей", "Polotsk regional museum", "Полацкі музей"],
  "augustow-canal-locks": ["Августовский канал шлюзы", "Augustow canal locks", "Аўгустоўскі канал шлюзы"],
  "gomel-youth-park": ["Гомель парк молодёжный", "Gomel park", "Гомель парк аттракционы"],
  "slutsk-fortress-remnants": ["Слуцк пояс", "Slutsk belt museum", "Слуцкі пояс музей"],
  "ushachi-lakes": ["Ушачи озёра", "Ushachi lakes Belarus", "Ушачы азёры"],
  "rogachev-mound": ["Рогачёв Курган Славы", "Rogachev Mound of Glory", "Рагачоў Курган Славы"],
  "dobrush-paper-mill": ["Добруш бумажная фабрика", "Dobrush paper mill", "Добруш папяровая фабрыка"],
  "loyev-museum": ["Лоев музей", "Loyev museum Dnieper", "Лоеў музей"],
  "gorodok-water-tower": ["Городок водонапорная башня", "Haradok water tower Belarus", "Гарадок вежа"],
  "postavy-estate": ["Поставы дворец Тизенгауза", "Pastavy Tyzenhaus palace", "Паставы палац"],
  "stolin-embankment": ["Столин набережная Горынь", "Stolin embankment", "Столін набярэжная"],
  "korman-church": ["Корма Покровская церковь", "Korma church Belarus", "Карма царква"],
};

const results = [];
const stillFailed = [];

const targets = TOP_BELARUS_ATTRACTIONS.filter(a => NEEDS_RESEARCH.has(a.id));

for (let i = 0; i < targets.length; i++) {
  const a = targets[i];
  process.stdout.write(`[${i + 1}/${targets.length}] ${a.name} (${a.city})... `);

  let bestResult = null;
  let bestSource = null;

  // Strategy 1: Search Russian Wikipedia and get page image
  const wikiQueries = CUSTOM_QUERIES[a.id] ?? [a.name, a.nameEn];
  for (const q of wikiQueries.slice(0, 2)) {
    const titles = await searchWikipedia(q, "ru");
    await sleep(150);
    for (const t of titles.slice(0, 2)) {
      const img = await getWikipediaPageImage(t, "ru");
      await sleep(150);
      if (img?.url) {
        bestResult = { ...img, source: `ruwiki:${t}` };
        bestSource = `ruwiki:${t}`;
        break;
      }
    }
    if (bestResult) break;
  }

  // Strategy 2: Search Commons with Russian/Belarusian terms
  if (!bestResult) {
    for (const q of wikiQueries) {
      const files = await searchCommons(q, 10);
      await sleep(150);
      for (const f of files.slice(0, 5)) {
        const info = await getImageInfo(f);
        await sleep(100);
        if (info && info.width >= 400) {
          // Skip stamps, coins, and very small images
          const titleLower = info.title.toLowerCase();
          if (titleLower.includes("stamp") || titleLower.includes("coin") || titleLower.includes("марк")) continue;
          if (info.width < 400) continue;
          bestResult = { ...info, source: `commons:${q}` };
          bestSource = `commons:${q}`;
          break;
        }
      }
      if (bestResult) break;
    }
  }

  // Strategy 3: Try English Wikipedia
  if (!bestResult) {
    for (const q of wikiQueries.slice(0, 2)) {
      const titles = await searchWikipedia(q, "en");
      await sleep(150);
      for (const t of titles.slice(0, 2)) {
        const img = await getWikipediaPageImage(t, "en");
        await sleep(150);
        if (img?.url) {
          bestResult = { ...img, source: `enwiki:${t}` };
          bestSource = `enwiki:${t}`;
          break;
        }
      }
      if (bestResult) break;
    }
  }

  if (bestResult) {
    results.push({
      id: a.id,
      name: a.name,
      city: a.city,
      region: a.region,
      category: a.category,
      newTitle: bestResult.title ?? "unknown",
      newUrl: bestResult.url,
      width: bestResult.width,
      height: bestResult.height,
      source: bestSource,
      desc: bestResult.desc ?? bestResult.extract ?? "",
      license: bestResult.license ?? "",
      author: bestResult.author ?? "",
    });
    console.log(`FOUND via ${bestSource}: ${bestResult.title ?? bestResult.url.slice(-60)}`);
  } else {
    stillFailed.push({ id: a.id, name: a.name, city: a.city });
    console.log("STILL FAILED");
  }
}

console.log(`\n════════════════════════════════════════`);
console.log(`Found: ${results.length}/${targets.length}`);
console.log(`Still failed: ${stillFailed.length}`);

const output = { results, stillFailed, generatedAt: new Date().toISOString() };
fs.writeFileSync("scripts/commons-second-pass-results.json", JSON.stringify(output, null, 2));
console.log(`\nSaved to scripts/commons-second-pass-results.json`);

if (stillFailed.length > 0) {
  console.log("\nSTILL FAILED:");
  for (const f of stillFailed) {
    console.log(`  [${f.id}] ${f.name} (${f.city})`);
  }
}
