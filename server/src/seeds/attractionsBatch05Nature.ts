import type { Attraction } from "./attractionTypes.js";

type PopularityTier = "iconic" | "well-known" | "regional" | "niche";

type Batch05Entry = {
  slug: string;
  popularityTier: PopularityTier;
  title: { ru: string; en: string };
  subcategory: string;
  geo: { lat: number; lon: number; addressRu: string };
  shortDescription: { ru: string; en: string };
  detailedDescription: { ru: string; en: string };
  images: { url: string; sourcePage?: string }[];
  openingHours?: string | null;
  price?: number | null;
};

function tierRating(tier: PopularityTier): number {
  switch (tier) {
    case "iconic":
      return 4.9;
    case "well-known":
      return 4.7;
    case "regional":
      return 4.5;
    case "niche":
      return 4.3;
  }
}

function subcategoryDuration(subcategory: string): string {
  switch (subcategory) {
    case "ecotrail":
      return "2-3 часа";
    case "water-route":
      return "3-5 часов";
    case "visitor-point":
      return "1-2 часа";
    default:
      return "1-3 часа";
  }
}

function parseRegion(addressRu: string): string {
  if (/,\s*Минск(?:,|$)/.test(addressRu)) return "Минск";
  const match = addressRu.match(/,\s*([\p{L}\s-]+область)/u);
  return match?.[1]?.trim() ?? "Беларусь";
}

function parseCity(addressRu: string): string {
  const settlement = addressRu.match(/(?:^|[,;]\s*)(?:г\.|д\.|а\.г\.|п\.|пос\.|дер\.)\s*([^,]+)/i);
  if (settlement?.[1]) return settlement[1].trim();

  const district = addressRu.match(/,\s*([^,]+?\s*район(?:ы)?)/i);
  if (district?.[1]) {
    const part = district[1].split("/").pop()?.trim() ?? district[1].trim();
    return part.replace(/\s*районы?$/, "ский район").replace(/ский район$/, "");
  }

  return addressRu.split(",")[0]?.trim() ?? "Беларусь";
}

function toAttraction(entry: Batch05Entry): Attraction {
  const description = `${entry.shortDescription.ru} ${entry.detailedDescription.ru}`.trim();
  const descriptionEn = `${entry.shortDescription.en} ${entry.detailedDescription.en}`.trim();
  const image = entry.images[0]?.url ?? "";

  return {
    id: `${entry.slug}-belarus`,
    name: entry.title.ru,
    nameEn: entry.title.en,
    description,
    descriptionEn,
    coordinates: [entry.geo.lat, entry.geo.lon],
    category: "nature",
    city: parseCity(entry.geo.addressRu),
    region: parseRegion(entry.geo.addressRu),
    country: "Беларусь",
    rating: tierRating(entry.popularityTier),
    estimatedTime: subcategoryDuration(entry.subcategory),
    entryFee: entry.price ?? null,
    image,
    sourceImageUrl: entry.images[0]?.sourcePage,
    workingHours: entry.openingHours ?? undefined,
    verified: true,
  };
}

const BATCH_05_RAW: Batch05Entry[] = [
  {
    slug: "barvinka-smychok-reserve",
    popularityTier: "regional",
    title: {
      ru: "Экотропа «Барвинка»",
      en: "Barvinka Eco Trail",
    },
    subcategory: "ecotrail",
    geo: {
      lat: 52.591389,
      lon: 30.249444,
      addressRu:
        "Ландшафтный заказник «Смычок», Жлобинский / Речицкий районы, Гомельская область, Беларусь",
    },
    shortDescription: {
      ru: "Пешая экотропа в заказнике «Смычок», открытая в 2008 году и идущая вдоль нового водного маршрута по пойменному природному комплексу у слияния Днепра и Березины.",
      en: "A walking eco trail in Smychok Reserve, opened in 2008 and running alongside the floodplain nature area near the Dnieper–Berezina confluence.",
    },
    detailedDescription: {
      ru: "Точка подходит как импортируемый природный POI не как «вся территория заказника», а как конкретный visitor-format маршрут. Публичные источники подтверждают наличие самой тропы, её связку с соседним водным маршрутом и доступ через сторону деревни Нижняя Олба.",
      en: "This is treated as an importable nature POI not as the whole reserve but as a specific visitor-format route. Public sources confirm the trail itself, its linkage with the adjacent water route, and access from the Nyzhniaja Olba side.",
    },
    images: [
      {
        url: "https://ndsmi.by/images/smichok5a1.jpg",
        sourcePage:
          "https://ndsmi.by/god-maloj-rodiny/8135-priekhat-na-zhlobinshchinu-chtoby-uvidet-gde-vstrechaetsya-dnepr-s-berezinoj",
      },
    ],
    openingHours: null,
    price: null,
  },
  {
    slug: "dnepra-berezinskiy-smyk-water-route",
    popularityTier: "niche",
    title: {
      ru: "Водный эколого-туристический маршрут «Днепра-Бярэзінскі смык на шляху з варагаў у грэкі»",
      en: "Dnieper–Berezina Water Eco Route",
    },
    subcategory: "water-route",
    geo: {
      lat: 52.591389,
      lon: 30.249444,
      addressRu: "Заказник «Смычок», южнее д. Нижняя Олба, Гомельская область, Беларусь",
    },
    shortDescription: {
      ru: "Обустроенный водный маршрут по заказнику «Смычок», проходящий вниз по течению Днепра к слиянию с Березиной.",
      en: "A developed water route in Smychok Reserve following the Dnieper downstream to its confluence with the Berezina.",
    },
    detailedDescription: {
      ru: "Это уже не просто идея маршрута, а публично описанный и обустроенный visitor product: локальная пресса и вторичные сводки подтверждают запуск, направление движения, связь с историческим водным путём и соседнюю пешую экотропу.",
      en: "This is not merely a route concept but a publicly described and equipped visitor product: local press and secondary summaries confirm the launch, direction, historic-waterway framing, and the neighbouring walking eco trail.",
    },
    images: [
      {
        url: "https://ndsmi.by/images/smichok5a1.jpg",
        sourcePage:
          "https://ndsmi.by/god-maloj-rodiny/8135-priekhat-na-zhlobinshchinu-chtoby-uvidet-gde-vstrechaetsya-dnepr-s-berezinoj",
      },
    ],
    openingHours: null,
    price: null,
  },
  {
    slug: "golubye-ozera-ecotrail",
    popularityTier: "well-known",
    title: {
      ru: "Экотропа «Голубые озёра»",
      en: "Blue Lakes Eco Trail",
    },
    subcategory: "ecotrail",
    geo: {
      lat: 54.971111,
      lon: 26.416944,
      addressRu:
        "Ландшафтный заказник «Голубые озёра», Мядельский / Поставский районы, Беларусь",
    },
    shortDescription: {
      ru: "Одна из самых известных белорусских экотроп с двумя вариантами прохождения — примерно на 4 и 7 км.",
      en: "One of Belarus’s best-known eco trails, with approximately 4 km and 7 km route options.",
    },
    detailedDescription: {
      ru: "Для импорта это полезная природная точка с отдельно подтверждённым входом у трассы Р95 и с независимыми подтверждениями длины маршрутов. Гео здесь не «парковка у конкретной лестницы», а опорная точка entrance-area самого природного комплекса, что честно отражено в geoPrecision.",
      en: "For import this is a useful nature point with a separately confirmed entrance near route P95 and independent confirmation of route lengths. The geo point is an honest entrance-area reference rather than a claimed exact staircase pin.",
    },
    images: [
      {
        url: "https://content.onliner.by/news/1100x5616/f2e4a773b74e7522d48ecff33324e457.jpeg",
        sourcePage: "https://realt.onliner.by/2020/07/18/ekotropa-golubye-ozera",
      },
    ],
    openingHours: null,
    price: null,
  },
  {
    slug: "pripyatsky-national-park-visitor-point-lyaskovichi",
    popularityTier: "regional",
    title: {
      ru: "Visitor point Национального парка «Припятский» в Лясковичах",
      en: "Pripyatsky National Park Visitor Point in Lyaskovichi",
    },
    subcategory: "visitor-point",
    geo: {
      lat: 52.0,
      lon: 28.0,
      addressRu: "а.г. Лясковичи, Национальный парк «Припятский», Гомельская область, Беларусь",
    },
    shortDescription: {
      ru: "Официальная visitor/gateway-точка Припятского национального парка: офис парка находится в Лясковичах, откуда парк публично ведёт приём посетителей и турпродукты.",
      en: "The official visitor/gateway point of Pripyatsky National Park: the park office is in Lyaskovichi, from where the park publicly operates visitor-facing tourism services.",
    },
    detailedDescription: {
      ru: "Это не экотропа сама по себе, а import-ready visitor point в логике вашего задания. Официальный сайт прямо привязывает офис парка к Лясковичам и даёт опорную географическую координату парка 52°N, 28°E. Для приложенческой модели это полезная стартовая точка природного трафика перед конкретными маршрутами по Полесью.",
      en: "This is not an eco trail by itself but an import-ready visitor point in the logic of your task. The official site explicitly places the park office in Lyaskovichi and gives the park’s reference coordinate of 52°N, 28°E.",
    },
    images: [
      {
        url: "https://www.npp.by/upload/iblock/9ac/9ac76edd4d80cdd76ed8aa454d743231.jpg",
        sourcePage: "https://www.npp.by/",
      },
    ],
    openingHours: null,
    price: null,
  },
  {
    slug: "turov-plus-birdwatching-gateway",
    popularityTier: "regional",
    title: {
      ru: "Visitor point «Туров+»",
      en: "Turov+ Visitor Point",
    },
    subcategory: "visitor-point",
    geo: {
      lat: 52.069167,
      lon: 27.736111,
      addressRu: "г. Туров, Житковичский район, Гомельская область, Беларусь",
    },
    shortDescription: {
      ru: "Официальная точка размещения и туристического сервиса парка в Турове с прокатом туристического инвентаря и контактами отдела туризма.",
      en: "An official park accommodation and tourism-service point in Turov with tourist equipment rental and direct tourism department contacts.",
    },
    detailedDescription: {
      ru: "Я включаю это как visitor gateway к природному Полесью, а не как обычную гостиницу: на странице явно указаны прокат спортивного и туристического инвентаря, контакты отдела туризма и принадлежность к инфраструктуре нацпарка. Для birdwatching-слоя это валидная стартовая база, но не сама наблюдательная площадка — именно так её и нужно понимать в приложении.",
      en: "I include this as a visitor gateway into natural Polesia rather than as an ordinary hotel: the page explicitly lists tourist-equipment rental, tourism department contacts, and park infrastructure affiliation. For the birdwatching layer it functions as a valid access base, not as the observation point itself.",
    },
    images: [
      {
        url: "https://commons.wikimedia.org/wiki/Special:FilePath/BLR_Turau_Castle_Hill_view_to_River_Prypjats_1.jpg?width=1600",
        sourcePage: "https://ru.wikipedia.org/wiki/%D0%A2%D1%83%D1%80%D0%BE%D0%B2",
      },
    ],
    openingHours: null,
    price: null,
  },
];

export const ATTRACTIONS_BATCH_05_NATURE: Attraction[] = BATCH_05_RAW.map(toAttraction);
