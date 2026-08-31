import type { CatalogCategory, CatalogThemeTag, ProtectedAreaTag, UnescoStatus } from "./contracts.js";

export type BelarusByCatalogEntry = {
  key: string;
  name: string;
  aliases: string[];
  category: CatalogCategory;
  sourceCategory?: string;
  themeTags: CatalogThemeTag[];
  unescoStatus?: UnescoStatus;
  protectedAreaTags?: ProtectedAreaTag[];
  city?: string;
  region?: string;
  coordinates?: [number, number];
  description?: string;
  address?: string;
  alesyaEnabled?: boolean;
  publishIfNew?: boolean;
  preferredCatalogIds?: string[];
  nearbyDistinctCatalogIds?: string[];

  /**
   * Explicit curator-reviewed exception to the generic 1 km create guard.
   * This does NOT create anything by itself: complete verified coordinates,
   * city, region, address and description are still mandatory.
   */
  allowNearbyCreate?: boolean;

  sources: Array<{ name: string; url: string; type: string; primary?: boolean }>;
};

export const BELARUS_BY_SOURCES = {
  heritage: "https://www.belarus.by/ru/travel/heritage",
  sightseeing: "https://www.belarus.by/ru/travel/belarus-life",
  eco: "https://www.belarus.by/ru/travel/ecotourism-in-belarus",
  religious: "https://www.belarus.by/ru/travel/religious-tourism-in-belarus",
  ethno: "https://www.belarus.by/ru/travel/ethno-tourism",
  military: "https://www.belarus.by/ru/travel/military-history-tourism",
  culinary: "https://www.belarus.by/ru/travel/culinary-tourism",
  active: "https://www.belarus.by/ru/travel/active-outdoor-tourism",
  agritourism: "https://www.belarus.by/ru/travel/agritourism-in-belarus",
  educational: "https://www.belarus.by/ru/travel/educational-tourism",
  business: "https://www.belarus.by/ru/travel/business-tourism",
  industrial: "https://www.belarus.by/ru/travel/industrial-tourism-in-belarus",
  hunting: "https://www.belarus.by/ru/travel/hunting-in-belarus",
  events: "https://www.belarus.by/ru/travel/event-tourism",
  alexandria: "https://www.belarus.by/ru/travel/ethno-tourism/alexandria-gathers-friends",
  unescoStruve: "https://whc.unesco.org/en/list/1187/",
  unescoTentativeWoodenPolesye: "https://whc.unesco.org/en/tentativelists/1901/",
  unescoIchBelarus: "https://ich.unesco.org/en/state/belarus-BY?info=elements-on-the-lists",
} as const;

const official = (url: string, type: string, primary = false) => ({
  name: url.includes("ich.unesco.org")
    ? "UNESCO Intangible Cultural Heritage"
    : url.includes("unesco.org")
      ? "UNESCO World Heritage Centre"
      : "Belarus.by",
  url,
  type,
  primary,
});

const objectSource = (name: string, url: string, primary = false) => ({
  name,
  url,
  type: "official-object",
  primary,
});

const sightseeing = (key: string, name: string, aliases: string[], extra: Partial<BelarusByCatalogEntry> = {}): BelarusByCatalogEntry => ({
  key,
  name,
  aliases,
  category: "culture",
  themeTags: ["sightseeing"],
  sources: [official(BELARUS_BY_SOURCES.sightseeing, "official-tourism", true)],
  ...extra,
});

/**
 * Curated official-tourism registry. It is intentionally a coverage map, not a
 * copy of Belarus.by articles. Existing canonical rows are enriched in place;
 * only entries with verified coordinates + BELTRIP-owned descriptions may be
 * created automatically.
 */
export const BELARUS_BY_CATALOG_REGISTRY: BelarusByCatalogEntry[] = [
  // UNESCO World Heritage properties. The Struve Arc is represented by its five Belarus station points.
  sightseeing("mir-castle", "Мирский замок", ["Замковый комплекс Мир", "Mir Castle Complex"], {
    unescoStatus: "world-heritage", themeTags: ["sightseeing", "unesco-world-heritage"],
    city: "Мир", region: "Гродненская область", coordinates: [53.451267, 26.472894],
    address: "ул. Красноармейская, 2, г.п. Мир, Кореличский район",
    preferredCatalogIds: ["mir-castle-mir-grodnenskaya-oblast"],
    description: "Мирский замок — исторический замковый комплекс в городском посёлке Мир и объект Всемирного наследия ЮНЕСКО.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true)],
  }),
  sightseeing("nesvizh-residence", "Дворцово-парковый ансамбль в Несвиже", [
    "Несвижский замок",
    "Nesvizh Residence",
    "Несвижский дворец",
    "Дворцово-парковый ансамбль Радзивиллов в Несвиже",
  ], {
    unescoStatus: "world-heritage", themeTags: ["sightseeing", "unesco-world-heritage"],
    city: "Несвиж", region: "Минская область", coordinates: [53.22278, 26.69139],
    address: "ул. Замковая, 2, Несвиж",
    preferredCatalogIds: ["nesvizh-palace-nesvizh-minskaya-oblast", "nesvizh-castle-nesvizh-minskaya-oblast"],
    description: "Дворцово-парковый ансамбль Радзивиллов в Несвиже объединяет историческую резиденцию, парк и связанные с комплексом памятники архитектуры.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.heritage, "official-tourism", true),
      { name: "UNESCO World Heritage Centre", url: "https://whc.unesco.org/en/list/1196/", type: "unesco" },
    ],
  }),
  {
    key: "belovezhskaya-pushcha", name: "Национальный парк «Беловежская пуща»",
    aliases: ["Беловежская пуща", "Belovezhskaya Pushcha", "Białowieża Forest"], category: "nature", sourceCategory: "park",
    themeTags: ["sightseeing", "unesco-world-heritage", "eco-tourism", "educational-tourism", "national-park", "biosphere"],
    unescoStatus: "world-heritage", protectedAreaTags: ["national-park", "biosphere"],
    city: "Каменюки", region: "Брестская область", coordinates: [52.564167, 23.804167],
    address: "аг. Каменюки, Каменецкий район, Брестская область",
    preferredCatalogIds: ["belovezhskaya-pushcha-visitor-centre-kamenyuki"],
    description: "Национальный парк «Беловежская пуща» сохраняет один из крупнейших массивов древнего равнинного леса Европы. Туристическую точку BELTRIP привязывает к основной инфраструктуре парка в Каменюках.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.eco, "official-tourism")],
  },
  ...([
    ["struve-tupischki", "Геодезический пункт Дуги Струве «Тупишки»", ["Тупишки", "Tupischki"], 54.291667, 26.045278, "Тупишки", "Гродненская область"],
    ["struve-lopati", "Геодезический пункт Дуги Струве «Лопаты»", ["Лопаты", "Lopati"], 53.560556, 24.869722, "Лопаты", "Гродненская область"],
    ["struve-ossownitza", "Геодезический пункт Дуги Струве «Оссовница»", ["Оссовница", "Ossownitza", "Ossovnitsa"], 52.289444, 25.649444, "Оссовница", "Брестская область"],
    ["struve-tchekutsk", "Геодезический пункт Дуги Струве «Чекутск»", ["Чекутск", "Tchekutsk", "Chekutsk"], 52.207778, 25.556389, "Чекутск", "Брестская область"],
    ["struve-leskowitschi", "Геодезический пункт Дуги Струве «Лесковичи»", ["Лесковичи", "Leskowitschi", "Leskovichi"], 52.160833, 25.571389, "Лесковичи", "Брестская область"],
  ] as const).map(([key, name, aliases, lat, lng, city, region]) => ({
    key, name, aliases: [...aliases], category: "culture" as const, sourceCategory: "heritage-site",
    themeTags: ["sightseeing", "unesco-world-heritage"] as CatalogThemeTag[], unescoStatus: "world-heritage" as const,
    city, region, coordinates: [lat, lng] as [number, number], address: `${city}, ${region}`, publishIfNew: true,
    description: `${name} — один из пяти белорусских пунктов серийного объекта Всемирного наследия ЮНЕСКО «Геодезическая дуга Струве». Историческая сеть XIX века использовалась для высокоточного измерения дуги меридиана.`,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism"), official(BELARUS_BY_SOURCES.unescoStruve, "unesco", true)],
  })),

  // UNESCO Tentative List anchors that are real visitable places.
  sightseeing("augustow-canal", "Августовский канал", ["Шлюз Домбровка Августовского канала", "Augustow Canal"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "active-tourism"],
    city: "Сопоцкин", region: "Гродненская область", coordinates: [53.862878, 23.622954],
    address: "шлюз Домбровка, Августовский канал, Гродненский район",
    preferredCatalogIds: ["dombrovka-lock-augustow-canal-sopotskin"],
    description: "Шлюз «Домбровка» — одна из основных туристических точек белорусской части Августовского канала. Карточка привязана к реальному шлюзу и используется как географический якорь для посещения канала.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true)],
  }),
  sightseeing("polotsk-sophia", "Софийский собор в Полоцке", ["Софийский собор", "Saint Sophia Cathedral Polotsk"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism"],
    city: "Полоцк", region: "Витебская область", coordinates: [55.485833, 28.758333],
    address: "ул. Замковая, 1, Полоцк",
    preferredCatalogIds: ["saint-sophia-cathedral-polotsk-vitebskaya-oblast"],
    description: "Софийский собор в Полоцке — один из главных памятников города и музейно-концертный объект на территории исторического Полоцка.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.religious, "official-tourism")],
  }),
  sightseeing("polotsk-transfiguration", "Спасо-Преображенская церковь в Полоцке", ["Спасо-Преображенская церковь", "Спасская церковь"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism"],
    city: "Полоцк", region: "Витебская область", coordinates: [55.504100, 28.780700],
    address: "территория Спасо-Евфросиниевского монастыря, Полоцк",
    nearbyDistinctCatalogIds: ["spaso-euphrosyne-monastery-polotsk-vitebskaya-oblast"],
    description: "Спасо-Преображенская церковь XII века находится на территории Спасо-Евфросиниевского монастыря в Полоцке. Это отдельный памятник и отдельная карточка, не подменяющая карточку монастыря.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.religious, "official-tourism")],
  }),
  sightseeing("kolozha", "Борисоглебская (Коложская) церковь", ["Коложская церковь", "Kalozha Church"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism"],
    city: "Гродно", region: "Гродненская область", coordinates: [53.678333, 23.818611],
    address: "ул. Коложа, Гродно",
    preferredCatalogIds: ["kalozha-church-grodno-grodnenskaya-oblast"],
    description: "Борисоглебская (Коложская) церковь XII века — один из важнейших памятников Гродно и редкий сохранившийся образец гродненской архитектурной школы.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.religious, "official-tourism")],
  }),
  sightseeing("kamai-church", "Костёл Святого Иоанна Крестителя в Камаи", ["Костёл в Камаи", "Kamai church"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism"],
    city: "Камаи", region: "Витебская область", coordinates: [55.060278, 26.605278],
    address: "ул. Гагарина, 1, аг. Камаи, Поставский район",
    description: "Костёл Святого Иоанна Крестителя в Камаи — храм оборонного типа начала XVII века и один из объектов серийной номинации белорусских укреплённых храмов в Предварительном списке ЮНЕСКО.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.religious, "official-tourism")],
  }),
  sightseeing("murovanka-church", "Церковь Рождества Богородицы в Мурованке", ["Мурованская церковь", "Muravanka church"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism"],
    city: "Мурованка", region: "Гродненская область", coordinates: [53.697643, 25.000078],
    address: "Церковная ул., 7А, д. Мурованка, Щучинский район",
    description: "Церковь Рождества Пресвятой Богородицы в Мурованке — готический храм-крепость XVI века и один из объектов серийной номинации белорусских укреплённых храмов в Предварительном списке ЮНЕСКО.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.religious, "official-tourism"), objectSource("Приход храма Рождества Пресвятой Богородицы в Мурованке", "https://murovanka.cerkov.ru/")],
  }),
  sightseeing("synkovichi-church", "Церковь Святого Михаила в Сынковичах", ["Сынковичская церковь", "Synkovichi church"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism"],
    city: "Сынковичи", region: "Гродненская область", coordinates: [53.123069, 25.157544],
    address: "д. Сынковичи, Зельвенский район, Гродненская область",
    description: "Церковь Святого Архангела Михаила в Сынковичах — один из наиболее известных храмов оборонного типа Беларуси и объект серийной номинации в Предварительном списке ЮНЕСКО.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.religious, "official-tourism")],
  }),
  sightseeing("brest-fortress-tentative", "Брестская крепость", ["Брестская крепость-герой", "Brest Fortress"], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "military-history"],
    city: "Брест", region: "Брестская область", coordinates: [52.081944, 23.658056],
    address: "ул. Героев обороны Брестской крепости, 60, Брест",
    preferredCatalogIds: ["brest-fortress-brest-brestskaya-oblast"],
    description: "Мемориальный комплекс «Брестская крепость-герой» — один из ключевых военно-исторических объектов Беларуси. Карточка привязана к территории мемориального комплекса в Бресте.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.sightseeing, "official-tourism")],
  }),
  sightseeing("zditovo-st-nikita-wooden-church", "Свято-Никитская церковь в Здитово", [
    "Церковь Святого Никиты в Здитово", "Свято-Никитская церковь", "St. Nikita Church in Zditovo", "Здитово",
  ], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism", "educational-tourism"],
    city: "Здитово", region: "Брестская область", coordinates: [52.196579, 24.059212],
    address: "д. Здитово, Жабинковский район, Брестская область",
    description: "Свято-Никитская церковь в Здитово — памятник деревянной культовой архитектуры Полесья. Этот храм указан UNESCO как один из характерных объектов западнополесской школы в объекте Предварительного списка «Worship wooden architecture (17th–18th centuries) in Polesye». Карточка BELTRIP привязана к реальному храму и не подменяет собой весь серийный объект.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.unescoTentativeWoodenPolesye, "unesco", true), official(BELARUS_BY_SOURCES.religious, "official-tourism")],
  }),
  sightseeing("oltush-transfiguration-wooden-church", "Спасо-Преображенская церковь в Олтуше", [
    "Церковь Преображения Господня в Олтуше", "Олтушская Спасо-Преображенская церковь", "Spasopreobrazhenskaya Church in Oltusha", "Oltusha church",
  ], {
    unescoStatus: "tentative", themeTags: ["sightseeing", "unesco-tentative", "religious-tourism", "educational-tourism"],
    city: "Олтуш", region: "Брестская область", coordinates: [51.682508, 23.958953],
    address: "аг. Олтуш, Малоритский район, Брестская область",
    description: "Спасо-Преображенская церковь в Олтуше — деревянный храм западнополесской традиции XVIII века. UNESCO указывает Олтушский храм среди характерных объектов серийной номинации деревянной культовой архитектуры Полесья в Предварительном списке.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.unescoTentativeWoodenPolesye, "unesco", true), official(BELARUS_BY_SOURCES.religious, "official-tourism")],
  }),

  // UNESCO Intangible Heritage is represented only where a tradition has a real,
  // visitable geographic anchor. Nationwide practices stay in the Alesya knowledge
  // base instead of being turned into fake POIs.
  sightseeing("kalyadnyya-tsari-semezhava", "Обряд «Колядные цари» в Семежево", [
    "Колядные цари", "Цари Семежево", "Калядныя цары", "Semezhava Kalyady Tsars",
  ], {
    unescoStatus: "intangible", themeTags: ["unesco-intangible", "ethno-tourism", "sightseeing"],
    city: "Семежево", region: "Минская область", coordinates: [52.951483, 27.002172],
    address: "аг. Семежево, Копыльский район, Минская область",
    description: "Семежево — место проведения традиционного рождественского обряда «Колядные цари», включённого в список нематериального культурного наследия ЮНЕСКО. Карточка обозначает населённый пункт и культурную традицию; дату проведения нужно проверять по актуальному календарю событий.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.ethno, "official-tourism"), official(BELARUS_BY_SOURCES.unescoIchBelarus, "unesco")],
  }),
  sightseeing("budslav-fest", "Будславский фест", [
    "Будславский фест", "Budslav Fest", "Будслав", "Праздник Будславской иконы Божией Матери",
  ], {
    unescoStatus: "intangible", themeTags: ["unesco-intangible", "religious-tourism", "ethno-tourism", "sightseeing"],
    city: "Будслав", region: "Минская область", coordinates: [54.787044, 27.451060],
    address: "Минская область, Мядельский район, аг. Будслав, ул. Красная Площадь, 11",
    description: "Будславский фест — ежегодная католическая паломническая традиция у Национального санктуария Матери Божией Будславской, включённая в список нематериального культурного наследия ЮНЕСКО. Карточка привязана к санктуарию; актуальные даты паломничества проверяются отдельно.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.religious, "official-tourism"), official(BELARUS_BY_SOURCES.unescoIchBelarus, "unesco")],
  }),
  sightseeing("yuravski-karahod-pahost", "Обряд «Юраўскі карагод» в Погосте", [
    "Юраўскі карагод", "Юрьевский хоровод", "Yuraw Karahod", "Погост Житковичский",
  ], {
    unescoStatus: "intangible", themeTags: ["unesco-intangible", "ethno-tourism", "religious-tourism", "sightseeing"],
    city: "Погост", region: "Гомельская область", coordinates: [52.055216, 27.862749],
    address: "д. Погост, Житковичский район, Гомельская область",
    description: "Деревня Погост Житковичского района — место бытования весеннего обряда «Юраўскі карагод», включённого в список нематериального культурного наследия ЮНЕСКО. Карточка показывает географическую привязку традиции; дату обряда нужно сверять с актуальным календарём.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.ethno, "official-tourism"), official(BELARUS_BY_SOURCES.unescoIchBelarus, "unesco")],
  }),
  sightseeing("neglyubka-textile-tradition", "Традиция неглюбского текстиля", [
    "Неглюбская текстильная традиция", "Неглюбские рушники", "Neglyubka textile tradition", "Неглюбка",
  ], {
    unescoStatus: "intangible", themeTags: ["unesco-intangible", "ethno-tourism", "sightseeing"],
    city: "Неглюбка", region: "Гомельская область", coordinates: [52.765000, 31.523333],
    address: "аг. Неглюбка, Ветковский район, Гомельская область",
    description: "Неглюбка — один из известных центров белорусского ручного ткачества. Карточка привязана к агрогородку и традиции неглюбского текстиля, включённой UNESCO в 2025 году в Список нематериального культурного наследия, нуждающегося в срочной охране.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.heritage, "official-tourism", true), official(BELARUS_BY_SOURCES.ethno, "official-tourism"), official(BELARUS_BY_SOURCES.unescoIchBelarus, "unesco")],
  }),

  // Current Belarus.by ethno-tourism anchor explicitly requested for BELTRIP.
  sightseeing("alexandria-kupalle", "Площадка праздника «Купалье — Александрия собирает друзей»", [
    "Александрия собирает друзей", "Купалье в Александрии", "Купалье Александрия", "Alexandria gathers friends",
  ], {
    category: "culture",
    themeTags: ["sightseeing", "ethno-tourism", "event-tourism", "agritourism"],
    city: "Александрия", region: "Могилёвская область", coordinates: [54.319444, 30.281111],
    address: "Шкловский район, берег Днепра у моста Копысь — Александрия",
    allowNearbyCreate: true,
    description: "Фестивальная площадка республиканского праздника «Купалье — Александрия собирает друзей» находится на берегу Днепра у автомобильного моста между Александрией и Копысью. Здесь проходят концерты, ярмарки ремёсел и купальские программы; даты конкретного года публикуются в календаре событий BELTRIP.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.alexandria, "official-tourism", true), official(BELARUS_BY_SOURCES.ethno, "official-tourism")],
  }),

  // Ecotourism: four national parks and two reserves from the official tourism page.
  {
    key: "braslav-lakes-national-park", name: "Национальный парк «Браславские озёра»", aliases: ["Браславские озёра", "Braslav Lakes National Park"],
    category: "nature", sourceCategory: "park", themeTags: ["sightseeing", "eco-tourism", "educational-tourism", "national-park"], protectedAreaTags: ["national-park"],
    city: "Браслав", region: "Витебская область", coordinates: [55.644444, 27.034722],
    address: "г. Браслав, Витебская область",
    preferredCatalogIds: ["braslav-lakes-national-park-visitor-centre-braslav"],
    description: "Национальный парк «Браславские озёра» объединяет озёрные и лесные ландшафты Браславского Поозерья. Карточка BELTRIP привязана к туристической точке в Браславе как старту для маршрутов по парку.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.eco, "official-tourism", true)],
  },
  {
    key: "narachansky-national-park",
    name: "Национальный парк «Нарочанский»",
    aliases: [
      "Нарочанский национальный парк",
      "Narachansky National Park",
    ],
    category: "nature",
    sourceCategory: "park",
    themeTags: [
      "sightseeing",
      "eco-tourism",
      "educational-tourism",
      "national-park",
    ],
    protectedAreaTags: ["national-park"],
    city: "Нарочь",
    region: "Минская область",
    coordinates: [54.909604, 26.706617],
    address: "222395, Минская область, Мядельский район, к.п. Нарочь, ул. Ленинская, 11",
    preferredCatalogIds: [
      "official-narachansky-national-park",
    ],
    nearbyDistinctCatalogIds: [
      "narach-lake-narach-minskaya-oblast",
    ],
    allowNearbyCreate: true,
    publishIfNew: true,
    description: "Национальный парк «Нарочанский» охраняет крупный комплекс озёрных, лесных и болотных ландшафтов Белорусского Поозерья. Карточка BELTRIP привязана к администрации и туристической инфраструктуре национального парка в курортном посёлке Нарочь; сама охраняемая территория значительно больше этой точки и включает множество природных комплексов и туристических маршрутов.",
    sources: [
      official(
        BELARUS_BY_SOURCES.eco,
        "official-tourism",
        true,
      ),
      objectSource(
        "Национальный парк «Нарочанский»",
        "https://narochpark.by/",
      ),
    ],
  },
  {
    key: "pripyatsky-national-park", name: "Национальный парк «Припятский»", aliases: [
      "Припятский национальный парк",
      "Pripyatsky National Park",
      "Визит-центр национального парка Припятский",
    ],
    category: "nature", sourceCategory: "park", themeTags: ["sightseeing", "eco-tourism", "educational-tourism", "national-park"], protectedAreaTags: ["national-park"],
    city: "Лясковичи", region: "Гомельская область", coordinates: [52.1147, 28.1594],
    address: "Гомельская область, Петриковский район, аг. Лясковичи, ул. Саши Глушко, 7а",
    preferredCatalogIds: ["pripyatsky-national-park-visitor-centre-lyaskovichi", "pripyatsky-national-park-gomelskaya-oblast-gomelskaya-oblast"],
    description: "Национальный парк «Припятский» сохраняет природные комплексы Припятского Полесья; туристическую точку BELTRIP привязывает к визит-центру в Лясковичах.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.eco, "official-tourism", true),
      objectSource("Национальный парк «Припятский»", "https://www.npp.by/"),
    ],
  },
  {
    key: "berezinsky-biosphere-reserve", name: "Березинский биосферный заповедник", aliases: ["Березинский заповедник", "Berezinsky Biosphere Reserve"],
    category: "nature", sourceCategory: "reserve", themeTags: ["sightseeing", "eco-tourism", "educational-tourism", "nature-reserve", "biosphere"], protectedAreaTags: ["nature-reserve", "biosphere"],
    city: "Домжерицы", region: "Витебская область", coordinates: [54.741844, 28.308654],
    address: "д. Домжерицы, Лепельский район, Витебская область",
    description: "Березинский биосферный заповедник сохраняет лесные, болотные и речные экосистемы северной Беларуси. Карточка BELTRIP привязана к туристической инфраструктуре в Домжерицах, откуда начинаются организованные экологические маршруты.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.eco, "official-tourism", true), objectSource("Березинский биосферный заповедник", "https://berezinsky.by/")],
  },
  {
    key: "polesie-radiation-reserve", name: "Полесский государственный радиационно-экологический заповедник", aliases: ["Полесский радиационно-экологический заповедник", "Polesie State Radiation-Ecological Reserve"],
    category: "nature", sourceCategory: "reserve", themeTags: ["eco-tourism", "nature-reserve"], protectedAreaTags: ["nature-reserve"],
    city: "Хойники", region: "Гомельская область", address: "Хойники, ул. Терешковой, 7", coordinates: [51.914777, 29.985432],
    description: "Административная точка Полесского государственного радиационно-экологического заповедника в Хойниках. Это территория со специальным режимом из-за радиационного загрязнения; BELTRIP не рекомендует самостоятельное посещение охраняемой территории без официального разрешения.",
    alesyaEnabled: false, publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.eco, "official-tourism", true), { name: "Официальный сайт заповедника", url: "https://zapovednik.by/", type: "official-object" }],
  },

  // Important protected wetland anchors named by the official ecotourism taxonomy.
  ...[
    ["yelnya", "Ландшафтный заказник «Ельня»", ["Ельня"], "Миоры", "Витебская область", 55.553056, 27.853056, "yelnya-landscape-reserve-miory-vitebskaya-oblast", "Крупный болотный комплекс в Миорском районе с организованными экологическими маршрутами, визит-центром и смотровыми точками."],
    ["sporovsky", "Республиканский заказник «Споровский»", ["Споровский заказник"], "Высокое", "Брестская область", 52.400786, 25.104091, "sporovsky-reserve-visitor-centre-vysokoe-brest-region", "Низинный болотный заказник Брестской области, где развиваются экопросветительские и орнитологические маршруты."],
    ["zvanets", "Республиканский заказник «Званец»", ["Заказник Званец"], "Дрогичин", "Брестская область", 52.151667, 25.242778, "zvanets-reserve-visitor-point-brest-region", "Крупный низинный болотный комплекс Полесья, важный для охраны водно-болотных экосистем и редких видов птиц."],
    ["olmany", "Ольманские болота", ["Экологическая тропа Ольманские болота"], "Ольманы", "Брестская область", 51.796921, 27.090276, "olmany-bogs-ecotrail-olmany-brest-region", "Один из крупнейших болотных массивов Беларуси; туристическую точку BELTRIP привязывает к официальной экологической тропе у Ольман."],
    ["middle-pripyat", "Заказник «Средняя Припять»", ["Средняя Припять", "Экотропа Озеро Блудное", "По лозовой долине"], "Кудричи", "Брестская область", 52.137685, 26.339699, "lake-bludnoe-ecotrail-kudrichi-brest-region", "Охраняемая пойма Припяти с болотными, луговыми и прибрежными экосистемами; карточка привязана к экологической тропе у озера Блудное."],
  ].map(([key, name, aliases, city, region, lat, lng, preferredId, description]) => ({
    key: key as string, name: name as string, aliases: aliases as string[], category: "nature" as const, sourceCategory: "reserve",
    themeTags: ["sightseeing", "eco-tourism", "educational-tourism", "zakaznik", "ramsar"] as CatalogThemeTag[],
    protectedAreaTags: ["zakaznik", "ramsar"] as ProtectedAreaTag[],
    city: city as string, region: region as string, coordinates: [lat as number, lng as number] as [number, number],
    address: `${city}, ${region}`,
    preferredCatalogIds: [preferredId as string], description: description as string, publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.eco, "official-tourism", true)],
  })),

  // Military-history anchors explicitly named by the official tourism overview.
  ...[
    ["stalin-line", "Историко-культурный комплекс «Линия Сталина»", ["Линия Сталина"]],
    ["wwii-museum-minsk", "Белорусский государственный музей истории Великой Отечественной войны", ["Музей истории Великой Отечественной войны", "Музей ВОВ"]],
  ].map(([key, name, aliases]) => sightseeing(key as string, name as string, aliases as string[], {
    themeTags: ["sightseeing", "military-history", "educational-tourism"],
    sources: [official(BELARUS_BY_SOURCES.military, "official-tourism", true)],
  })),
  sightseeing("krasny-bereg", "Мемориал детям — жертвам войны в Красном Береге", [
    "Красный Берег",
    "Мемориал Красный Берег",
    "Памятник детям-жертвам Великой Отечественной войны",
  ], {
    themeTags: ["sightseeing", "military-history", "educational-tourism"],
    city: "Красный Берег", region: "Гомельская область", coordinates: [52.963056, 29.776111],
    address: "Гомельская область, Жлобинский район, Красный Берег",
    nearbyDistinctCatalogIds: ["krasny-bereg-estate-krasnyy-bereg-gomelskaya-oblast", "red-bereg-palace-red-bereg-gomelskaya-oblast"],
    description: "Мемориал в Красном Береге посвящён детям — жертвам Великой Отечественной войны и расположен на территории бывшего детского лагеря.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.military, "official-tourism", true),
      objectSource("Жлобинский историко-краеведческий музей", "https://zhlobin-museum.by/memorial"),
    ],
  }),

  // Industrial-tourism anchors explicitly named by Belarus.by. These reuse
  // reviewed canonical seed rows and keep current visit schedules out of the
  // description because factory excursions normally require advance booking.
  sightseeing("belaz-industrial-tour", "Промышленный тур БЕЛАЗа", ["БЕЛАЗ", "Экскурсия на БЕЛАЗ", "BELAZ Industrial Tour"], {
    category: "culture", sourceCategory: "industrial",
    themeTags: ["sightseeing", "industrial-tourism", "educational-tourism"],
    city: "Жодино", region: "Минская область", coordinates: [54.097431, 28.316603],
    preferredCatalogIds: ["belaz-industrial-tour-zhodzina-minsk-region"],
    description: "Промышленная экскурсия на БЕЛАЗе в Жодино знакомит с производством карьерной техники и историей предприятия. Формат посещения и доступные даты необходимо подтверждать у предприятия перед поездкой.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.industrial, "official-tourism", true)],
  }),
  sightseeing("mtz-industrial-tour", "Промышленный тур МТЗ", ["МТЗ", "Минский тракторный завод", "MTZ Industrial Tour"], {
    category: "culture", sourceCategory: "industrial",
    themeTags: ["sightseeing", "industrial-tourism", "educational-tourism"],
    city: "Минск", region: "г. Минск", coordinates: [53.88903, 27.619377],
    preferredCatalogIds: ["mtz-industrial-tour-minsk"],
    description: "Промышленная экскурсия на Минском тракторном заводе знакомит с производством тракторов BELARUS и историей предприятия. Посещение проводится по правилам предприятия и требует проверки актуального расписания.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.industrial, "official-tourism", true)],
  }),

  // Business-tourism anchor: Belarus.by describes international exhibitions and forums as a core
  // business-tourism format. BELTRIP stores a real venue rather than inventing a generic POI.
  sightseeing("belexpo-business-venue", "Минский международный выставочный центр BELEXPO", ["BELEXPO", "БелЭкспо", "Минский международный выставочный центр"], {
    category: "culture", sourceCategory: "business-venue",
    themeTags: ["sightseeing", "business-tourism", "event-tourism", "educational-tourism"],
    city: "Минск", region: "г. Минск", coordinates: [53.968246, 27.556522],
    address: "Минск, ул. Павлины Медёлки, 24",
    description: "Минский международный выставочный центр BELEXPO — площадка для выставок, конгрессов, форумов и других деловых мероприятий. Конкретные события и режим посещения необходимо проверять в актуальном календаре и у организатора.",
    publishIfNew: true,
    sources: [official(BELARUS_BY_SOURCES.business, "official-tourism", true), objectSource("BELEXPO", "https://www.belexpo.by/")],
  }),

  // Active-tourism anchor with an explicitly reviewed legacy identity and official coordinates.
  sightseeing("silichi", "Республиканский горнолыжный центр «Силичи»", ["Силичи", "Горнолыжный центр Силичи"], {
    category: "entertainment", themeTags: ["sightseeing", "active-tourism"],
    city: "Логойский район", region: "Минская область", coordinates: [54.156667, 27.837778],
    address: "223116, Минская область, Логойский район, РГЦ «Силичи»",
    allowNearbyCreate: true,
    preferredCatalogIds: [
      "official-silichi",
      "silichi-ski-centre-logoyskiy-rayon-minskaya-oblast",
    ],
    description: "Республиканский горнолыжный центр «Силичи» — круглогодичный комплекс активного отдыха в Логойском районе Минской области.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.active, "official-tourism", true),
      objectSource("Республиканский горнолыжный центр «Силичи»", "https://silichy.by/"),
    ],
  }),

  // A real visitor complex mentioned by the current official gastronomy page.
  sightseeing("sula", "Парк истории «Великое княжество Сула»", ["Великое княжество Сула", "Сула", "Парк истории Сула"], {
    themeTags: ["sightseeing", "ethno-tourism", "gastronomic-tourism"],
    city: "Сула", region: "Минская область", coordinates: [53.738789, 26.883066],
    address: "Минская область, Столбцовский район, д. Сула, ул. Центральная, 14В/3",
    description: "Парк истории «Сула» — туристический комплекс в Столбцовском районе с историческими экспозициями, ремёслами и тематическими маршрутами.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.culinary, "official-tourism", true),
      official(BELARUS_BY_SOURCES.ethno, "official-tourism"),
      objectSource("Парк истории «Сула»", "https://parksula.by/"),
    ],
  }),

  // Major sightseeing anchors from the current official "what to see" overview.
  ...[
    ["grodno-old-castle", "Старый замок в Гродно", ["Старый замок"]],
    ["grodno-new-castle", "Новый замок в Гродно", ["Новый замок"]],
    ["kreva-castle", "Кревский замок", ["Крево"]],
    ["halshany-castle", "Гольшанский замок", ["Гольшаны"]],
    ["lida-castle", "Лидский замок", ["Замок Гедимина в Лиде"]],
    ["ruzhany-palace", "Ружанский дворец", ["Дворец Сапег в Ружанах"]],
    ["kosava-palace", "Дворец Пусловских", ["Коссовский дворец", "Дворец Пусловских в Коссово"]],
    ["zhilichi-palace", "Дворцово-парковый ансамбль Булгаков в Жиличах", ["Дворец Булгаков"]],
    ["potemkin-palace", "Дворец Потёмкина в Кричеве", ["Дворец Потемкина"]],
    ["kamianets-tower", "Каменецкая башня", ["Белая вежа"]],
    ["khatyn", "Мемориальный комплекс «Хатынь»", ["Хатынь"]],
    ["trostenets", "Мемориальный комплекс «Тростенец»", ["Тростенец"]],
    ["buinichi", "Мемориальный комплекс «Буйничское поле»", ["Буйничское поле"]],
    ["bobruisk-fortress", "Бобруйская крепость", ["Bobruisk Fortress"]],
    ["zhirovichi", "Успенский Жировичский монастырь", ["Жировичский монастырь"]],
  ].map(([key, name, aliases]) => sightseeing(key as string, name as string, aliases as string[], {
    themeTags: ["sightseeing", /монастыр/i.test(name as string) ? "religious-tourism" : /крепост|поле|тростен|хатын/i.test(name as string) ? "military-history" : "sightseeing"].filter((value, index, all) => all.indexOf(value) === index) as CatalogThemeTag[],
  })),
  sightseeing("navahrudak-castle", "Новогрудский замок", [
    "Замковая гора Новогрудок",
    "Замковая гора в Новогрудке",
    "Замок в Новогрудке",
    "Руины Новогрудского замка",
  ], {
    city: "Новогрудок",
    region: "Гродненская область",
    coordinates: [53.5972, 25.8256],
    address: "Замковая гора, Новогрудок, Гродненская область",
    preferredCatalogIds: [
      "novogrudok-hillfort-viewpoint-grodno-region",
      "navahrudak-castle-novogrudok-grodnenskaya-oblast",
    ],
    description: "Новогрудский замок — руины средневекового замкового комплекса на Замковой горе в Новогрудке. BELTRIP использует существующую карточку Замковой горы как физическую точку замка и не создаёт рядом дубль.",
    publishIfNew: true,
  }),
  sightseeing("lubcha-castle", "Любчанский замок", [
    "Любча",
    "Замок в Любче",
    "Любчанскі замак",
  ], {
    city: "Любча",
    region: "Гродненская область",
    coordinates: [53.7520, 26.0688],
    address: "г.п. Любча, Новогрудский район, Гродненская область",
    preferredCatalogIds: [
      "official-lubcha-castle",
      "lyubcha-castle-lyubcha-grodnenskaya-oblast",
    ],
    allowNearbyCreate: true,
    description: "Любчанский замок — исторический замковый комплекс на берегу Немана в городском посёлке Любча Новогрудского района.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.sightseeing, "official-tourism", true),
      objectSource("Фонд «Любчанский замок»", "https://lubcza.by/"),
    ],
  }),
  sightseeing("gomel-palace", "Дворец Румянцевых и Паскевичей", [
    "Гомельский дворец",
    "Гомельский дворцово-парковый ансамбль",
    "Дворец Румянцевых — Паскевичей",
  ], {
    city: "Гомель", region: "Гомельская область", coordinates: [52.423611, 31.016667],
    preferredCatalogIds: ["gomel-palace-and-park-ensemble-gomel", "gomel-palace-and-park-ensemble-gomel-gomelskaya-oblast", "gomel-palace-gomel-gomelskaya-oblast"],
    description: "Гомельский дворцово-парковый ансамбль объединяет дворец Румянцевых и Паскевичей с историческим парком и музейными объектами.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.sightseeing, "official-tourism", true),
      objectSource("Гомельский дворцово-парковый ансамбль", "https://www.palacegomel.by/"),
    ],
  }),

  // Religious-tourism anchors from the current official tourism guide. Existing
  // canonical seed rows are enriched; reviewed localities may be created as drafts.
  sightseeing("gervyaty-holy-trinity", "Костёл Святой Троицы в Гервятах", ["Троицкий костёл в Гервятах", "Гервятский костёл"], {
    themeTags: ["sightseeing", "religious-tourism"],
    preferredCatalogIds: ["holy-trinity-church-gervyaty-grodnenskaya-oblast"],
    sources: [official(BELARUS_BY_SOURCES.religious, "official-tourism", true)],
  }),
  sightseeing("ivye-mosque", "Ивьевская мечеть", ["Мечеть в Ивье", "Ивьевская татарская мечеть"], {
    themeTags: ["sightseeing", "religious-tourism", "ethno-tourism"],
    preferredCatalogIds: ["iwye-mosque-iwye-grodno-region"],
    sources: [official(BELARUS_BY_SOURCES.religious, "official-tourism", true), official(BELARUS_BY_SOURCES.ethno, "official-tourism")],
  }),
  sightseeing("grodno-choral-synagogue", "Большая хоральная синагога в Гродно", ["Гродненская хоральная синагога", "Большая синагога Гродно"], {
    themeTags: ["sightseeing", "religious-tourism"],
    preferredCatalogIds: ["great-choral-synagogue-grodno-grodnenskaya-oblast"],
    sources: [official(BELARUS_BY_SOURCES.religious, "official-tourism", true)],
  }),

  // Ethno-tourism anchors. These are actual museums/complexes, not abstract traditions.
  ...[
    ["strochitsy", "Белорусский государственный музей народной архитектуры и быта", ["Строчицы", "Музей народной архитектуры и быта"]],
    ["vetka-museum", "Ветковский музей старообрядчества и белорусских традиций", ["Ветковский музей"]],
  ].map(([key, name, aliases]) => sightseeing(key as string, name as string, aliases as string[], {
    themeTags: ["sightseeing", "ethno-tourism"],
    sources: [official(BELARUS_BY_SOURCES.ethno, "official-tourism", true)],
  })),
  sightseeing("dudutki", "Дудутки", [
    "Музейный комплекс Дудутки",
    "Этнографический музей Дудутки",
    "Музейный комплекс старинных народных ремесел и технологий Дудутки",
  ], {
    themeTags: ["sightseeing", "ethno-tourism", "gastronomic-tourism"],
    city: "Птичь",
    region: "Минская область",
    coordinates: [53.596850, 27.685313],
    address: "222845, Минская область, Пуховичский район, деревня Птичь",
    preferredCatalogIds: [
      "official-dudutki",
      "dudutki-ethnographic-museum-ptich-minskaya-oblast",
    ],
    allowNearbyCreate: true,
    description: "«Дудутки» — музейный комплекс старинных народных ремёсел и технологий в Пуховичском районе. Комплекс знакомит с традиционным бытом, ремёслами, технологиями и гастрономической культурой Беларуси.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.ethno, "official-tourism", true),
      official(BELARUS_BY_SOURCES.culinary, "official-tourism"),
      objectSource("Музейный комплекс «Дудутки»", "https://dudutki.by/"),
    ],
  }),

  sightseeing("sviatsk-volovich-palace", "Дворец Воловичей в Святске", [
    "Дворцово-парковый комплекс Святск",
    "Вялікі Свяцк Валовічаў",
    "Свяцкі палац",
    "Дворец Валовичей в Святске",
  ], {
    themeTags: ["sightseeing", "educational-tourism"],
    city: "Святск",
    region: "Гродненская область",
    coordinates: [53.797569, 23.660862],
    address: "Гродненская область, Гродненский район, д. Святск",
    description: "Дворец Воловичей — центральная часть дворцово-паркового комплекса «Вялікі Свяцк Валовічаў», памятника архитектуры и садово-паркового искусства конца XVIII — начала XIX века.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.sightseeing, "official-tourism"),
      objectSource("Дворцово-парковый комплекс «Вялікі Свяцк Валовічаў»", "https://sviatskipalac.by/", true),
    ],
  }),

  sightseeing("victory-square-minsk", "Площадь Победы в Минске", [
    "Площадь Победы Минск",
    "Монумент Победы в Минске",
    "Плошча Перамогі",
  ], {
    themeTags: ["sightseeing", "military-history", "educational-tourism"],
    city: "Минск",
    region: "г. Минск",
    coordinates: [53.908611, 27.575061],
    address: "пл. Победы, Минск",
    allowNearbyCreate: true,
    description: "Площадь Победы в Минске — один из главных мемориальных ансамблей столицы. В центре площади расположен Монумент Победы и Вечный огонь.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.sightseeing, "official-tourism", true),
      official(BELARUS_BY_SOURCES.military, "official-tourism"),
    ],
  }),

  sightseeing("bezdezh-fartushok", "Музей народного творчества «Бездежский фартушок»", [
    "Бездежский фартушок",
    "Бездежскі фартушок",
    "Музей Бездежский фартушок",
  ], {
    themeTags: ["sightseeing", "ethno-tourism", "educational-tourism"],
    city: "Бездеж",
    region: "Брестская область",
    coordinates: [52.312943, 25.309904],
    address: "ул. Пионерская, 9, аг. Бездеж, Дрогичинский район, Брестская область",
    allowNearbyCreate: true,
    description: "Музей народного творчества «Бездежский фартушок» знакомит с традиционным полесским ткачеством, одеждой, бытом и ремёслами.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.ethno, "official-tourism", true),
      objectSource("Музей народного творчества «Бездежский фартушок»", "https://fartushok.by/"),
    ],
  }),

  sightseeing("island-of-tears", "Остров Мужества и Скорби", [
    "Остров слёз",
    "Остров слез",
    "Остров Мужества и Скорби в Минске",
  ], {
    themeTags: ["sightseeing", "military-history", "educational-tourism"],
    city: "Минск",
    region: "г. Минск",
    coordinates: [53.909883, 27.554589],
    address: "ул. Старовиленская, остров на р. Свислочь, Минск",
    allowNearbyCreate: true,
    description: "Остров Мужества и Скорби, известный как Остров слёз, — минский мемориал белорусским воинам-интернационалистам.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.sightseeing, "official-tourism", true),
      official(BELARUS_BY_SOURCES.military, "official-tourism"),
    ],
  }),

  sightseeing("budslav-sanctuary", "Национальный санктуарий Матери Божией Будславской", [
    "Будславский костёл",
    "Будславский костел",
    "Костёл Успения Пресвятой Девы Марии в Будславе",
    "Санктуарий Матери Божией Будславской",
  ], {
    themeTags: ["sightseeing", "religious-tourism"],
    city: "Будслав",
    region: "Минская область",
    coordinates: [54.787044, 27.451060],
    address: "ул. Красная Площадь, 8, аг. Будслав, Мядельский район, Минская область",
    nearbyDistinctCatalogIds: ["official-budslav-fest"],
    description: "Национальный санктуарий Матери Божией Будславской — постоянный религиозный и архитектурный объект в Будславе, отдельный от ежегодного Будславского феста.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.religious, "official-tourism", true),
      official(BELARUS_BY_SOURCES.heritage, "official-tourism"),
      objectSource("Национальный санктуарий Матери Божией Будславской", "https://budslau.by/"),
    ],
  }),

  sightseeing("mosar-st-anne", "Костёл Святой Анны в Мосаре", [
    "Костел Святой Анны в Мосаре",
    "Костёл Святой Анны Мосар",
    "Мосарский костёл Святой Анны",
  ], {
    themeTags: ["sightseeing", "religious-tourism"],
    city: "Мосар",
    region: "Витебская область",
    coordinates: [55.226157, 27.466809],
    address: "д. Мосар, Глубокский район, Витебская область",
    description: "Костёл Святой Анны в Мосаре — известный католический храм конца XVIII века и заметный религиозно-архитектурный объект Белорусского Поозерья.",
    publishIfNew: true,
    sources: [
      official(BELARUS_BY_SOURCES.religious, "official-tourism", true),
    ],
  }),

  sightseeing("father-frost-estate", "Поместье белорусского Деда Мороза", [
    "Поместье Деда Мороза в Беловежской пуще",
    "Резиденция белорусского Деда Мороза",
    "Резиденция Деда Мороза в Беловежской пуще",
  ], {
    category: "entertainment",
    themeTags: ["sightseeing"],
    city: "Каменюки",
    region: "Брестская область",
    coordinates: [52.617168, 23.899340],
    address: "Каменецкий район, территория Национального парка «Беловежская пуща»",
    allowNearbyCreate: true,
    description: "Поместье белорусского Деда Мороза — самостоятельный круглогодичный туристический объект на территории Национального парка «Беловежская пуща».",
    publishIfNew: true,
    sources: [
      objectSource(
        "Национальный парк «Беловежская пуща»",
        "https://npbp.brestobl.com/marsh/ded/index.html",
        true
      ),
      official(BELARUS_BY_SOURCES.sightseeing, "official-tourism"),
    ],
  }),

  sightseeing("krasny-bereg-estate", "Дворцово-парковый ансамбль в Красном Береге", [
    "Усадьба Козелл-Поклевских",
    "Усадьба Козелл-Поклевских в Красном Береге",
    "Дворец Козелл-Поклевских",
  ], {
    themeTags: ["sightseeing", "educational-tourism"],
    city: "Красный Берег",
    region: "Гомельская область",
    preferredCatalogIds: ["red-bereg-palace-red-bereg-gomelskaya-oblast"],
    nearbyDistinctCatalogIds: ["official-krasny-bereg"],
    description: "Дворцово-парковый ансамбль в Красном Береге — историческая усадьба Козелл-Поклевских, отдельная от расположенного рядом военного мемориала.",
    publishIfNew: false,
    sources: [
      official(BELARUS_BY_SOURCES.sightseeing, "official-tourism", true),
    ],
  }),
];
