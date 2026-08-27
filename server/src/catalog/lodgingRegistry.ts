import { ATTRACTIONS_BATCH_15_COUNTRY_COMPLEXES } from "../seeds/attractionsBatch15CountryComplexes.js";

export type V10LodgingEntry = {
  id: string;
  name: string;
  description: string;
  city: string;
  region: string;
  address: string;
  coordinates: [number, number];
  website: string;
  phone?: string;
  email?: string;
  sourceName: string;
  photoPageUrl: string;
  photoUrl?: string;
  workingHours?: string;
  sourceTags?: string[];
  priority: "required" | "regional" | "curated";
};

const REQUIRED_LODGING: V10LodgingEntry[] = [
  {
    id: "lodging-mir-castle-hotel",
    name: "Гостиница «Мирский замок»",
    description: "Гостиница расположена непосредственно в музейном комплексе «Мирский замок» в городском посёлке Мир. Это один из главных исторических вариантов размещения страны рядом с объектом Всемирного наследия ЮНЕСКО.",
    city: "Мир",
    region: "Гродненская область",
    address: "ул. Красноармейская, 2, г.п. Мир",
    coordinates: [53.451267, 26.472894],
    website: "https://mirzamak.by/",
    phone: "+375 (1596) 36-2-92",
    sourceName: "Музей «Замковый комплекс «Мир»",
    photoPageUrl: "https://mirzamak.by/",
    workingHours: "Круглосуточное проживание; заселение и услуги уточнять при бронировании",
    sourceTags: ["lodging", "accommodation", "hotel", "castle-hotel", "historic-stay", "unesco"],
    priority: "required",
  },
  {
    id: "lodging-palac-nesvizh",
    name: "Гостиница «Палац»",
    description: "Гостиница «Палац» находится в дворцово-парковом ансамбле Радзивиллов в Несвиже и позволяет остановиться непосредственно на территории одного из главных исторических комплексов Беларуси.",
    city: "Несвиж",
    region: "Минская область",
    address: "ул. Замковая, 2, Несвиж",
    coordinates: [53.222780, 26.691390],
    website: "https://www.palacehotel.by/",
    phone: "+375 44 778 66 04",
    email: "hotelpalacnesvizh@gmail.com",
    sourceName: "Гостиница «Палац»",
    photoPageUrl: "https://www.palacehotel.by/",
    workingHours: "Круглосуточное проживание; заселение и услуги уточнять при бронировании",
    sourceTags: ["lodging", "accommodation", "hotel", "castle-hotel", "historic-stay", "unesco"],
    priority: "required",
  },
  {
    id: "lodging-belye-luga",
    name: "Туристическая деревня «Белые луга»",
    description: "Туристическая деревня «Белые луга» — загородный комплекс в деревне Тиневичи с отдельными домами и инфраструктурой для отдыха на природе.",
    city: "Тиневичи",
    region: "Гродненская область",
    address: "д. Тиневичи, 10",
    coordinates: [53.397300, 25.972600],
    website: "https://luga.by/",
    phone: "+375 29 392-39-23",
    sourceName: "Туристическая деревня «Белые луга»",
    photoPageUrl: "https://luga.by/",
    workingHours: "По предварительному бронированию",
    sourceTags: ["lodging", "accommodation", "country-stay", "eco-lodge", "interesting-stay"],
    priority: "required",
  },
  {
    id: "lodging-nanosy-otdyh",
    name: "Этнокультурный комплекс «Наносы Отдых»",
    description: "«Наносы Отдых» — этнокультурный туристический комплекс на Нарочи с гостевыми домами и программами отдыха, связанными с белорусской культурой и природой региона.",
    city: "Наносы",
    region: "Минская область",
    address: "д. Наносы, 2А, корп. 3",
    coordinates: [54.861716, 26.712564],
    website: "https://nanosyotdyh.by/",
    phone: "+375 29 620-52-56",
    sourceName: "Этнокультурный комплекс «Наносы Отдых»",
    photoPageUrl: "https://nanosyotdyh.by/",
    workingHours: "По предварительному бронированию",
    sourceTags: ["lodging", "accommodation", "ethno", "eco-lodge", "interesting-stay"],
    priority: "required",
  },
  {
    id: "lodging-kvetki-yablyni",
    name: "Пансионат «Кветкі Яблыні»",
    description: "«Кветкі Яблыні» — загородный экоотель в Людвиново Вилейского района, рассчитанный на спокойный отдых рядом с природными территориями Минской области.",
    city: "Людвиново",
    region: "Минская область",
    address: "аг. Людвиново, Вилейский район",
    coordinates: [54.546813, 27.285812],
    website: "https://kvetky.by/",
    phone: "+375 29 652-02-41",
    email: "ecootel@ecootel.by",
    sourceName: "Экоотель «Кветкі Яблыні»",
    photoPageUrl: "https://kvetky.by/",
    workingHours: "По предварительному бронированию",
    sourceTags: ["lodging", "accommodation", "eco-lodge", "country-stay", "interesting-stay"],
    priority: "required",
  },
];

const REGIONAL_LODGING: V10LodgingEntry[] = [
  {
    id: "lodging-hermitage-brest",
    name: "Отель «Эрмитаж»",
    description: "Четырёхзвёздочный отель в историческом центре Бреста на улице Чкалова. Удобен для городской поездки и посещения Брестской крепости и центральных достопримечательностей.",
    city: "Брест", region: "Брестская область", address: "ул. Чкалова, 7, Брест",
    coordinates: [52.093992, 23.681145], website: "https://www.belarushotels.by/ru/hotels/brest/hermitage",
    phone: "+375 162 27 60 00", sourceName: "Belarushotels.by — Отель Эрмитаж",
    photoPageUrl: "https://www.belarushotels.by/ru/hotels/brest/hermitage", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "city-hotel", "historic-centre"], priority: "regional",
  },
  {
    id: "lodging-rynkavka-brest",
    name: "Туристический комплекс «Рыньковка»",
    description: "Загородный туристический комплекс рядом с Брестом с гостиницей, гостевыми домами, рестораном и инфраструктурой для отдыха.",
    city: "Брест", region: "Брестская область", address: "Брестский район, трасса М1, 8-й км, 2",
    coordinates: [52.151779, 23.675728], website: "https://rinkavka.by/", sourceName: "Туристический комплекс «Рыньковка»",
    photoPageUrl: "https://rinkavka.by/", workingHours: "Круглосуточное проживание; услуги по расписанию",
    sourceTags: ["lodging", "hotel", "country-stay", "interesting-stay"], priority: "regional",
  },
  {
    id: "lodging-chalet-greenwood-brest",
    name: "Chalet Greenwood",
    description: "Загородный экоотель у Белого озера в Брестском районе. Подходит для природного отдыха, поездок к Бресту и юго-западным туристическим маршрутам области.",
    city: "Знаменка", region: "Брестская область", address: "Брестский район, Знаменский сельсовет, 47/1, у Белого озера",
    coordinates: [51.813230, 23.704925], website: "https://www.greenwood-blr.ru/", sourceName: "Chalet Greenwood",
    photoPageUrl: "https://www.greenwood-blr.ru/", workingHours: "По предварительному бронированию",
    sourceTags: ["lodging", "hotel", "eco-lodge", "lake", "interesting-stay"], priority: "regional",
  },
  {
    id: "lodging-kamenyuki-belovezhskaya-pushcha",
    name: "Гостиничный комплекс «Каменюки»",
    description: "Гостиничный комплекс у основной туристической инфраструктуры Национального парка «Беловежская пуща» в Каменюках — удобная база для посещения парка.",
    city: "Каменюки", region: "Брестская область", address: "аг. Каменюки, Каменецкий район, территория Национального парка «Беловежская пуща»",
    coordinates: [52.571957, 23.802166], website: "https://npbp.brestobl.com/turizm/servis/gost1.html", sourceName: "Национальный парк «Беловежская пуща»",
    photoPageUrl: "https://npbp.brestobl.com/turizm/servis/gost1.html", workingHours: "Круглосуточное проживание; бронирование уточнять",
    sourceTags: ["lodging", "hotel", "national-park", "eco-lodge", "belovezhskaya-pushcha"], priority: "regional",
  },
  {
    id: "lodging-kronon-park-hotel-grodno",
    name: "Kronon Park Hotel",
    description: "Бутик-отель и ресторан в живописном лесном массиве Пышки в Гродно. Один из наиболее характерных необычных вариантов городского размещения региона.",
    city: "Гродно", region: "Гродненская область", address: "урочище Пышки, 19, Гродно",
    coordinates: [53.680565, 23.787514], website: "https://kronon.by/", phone: "+375 29 360 00 50", email: "info@kronon.by",
    sourceName: "Kronon Park Hotel", photoPageUrl: "https://kronon.by/", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "boutique-hotel", "forest", "interesting-stay"], priority: "regional",
  },
  {
    id: "lodging-neman-hotel-grodno",
    name: "Отель «Неман»",
    description: "Современный городской отель в Гродно рядом с центром, парком Жилибера и ключевыми историческими объектами города.",
    city: "Гродно", region: "Гродненская область", address: "ул. Калиновского, 1, Гродно",
    coordinates: [53.690926, 23.824346], website: "https://neman-spa.by/", phone: "+375 29 101-67-67", email: "neman_gh@mail.ru",
    sourceName: "Отель «Неман»", photoPageUrl: "https://neman-spa.by/", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "city-hotel"], priority: "regional",
  },
  {
    id: "lodging-semashko-grodno",
    name: "Гостиница «Семашко»",
    description: "Комфортабельная гостиница в Гродно с бассейном, сауна-клубом, рестораном и удобным доступом к историческому центру.",
    city: "Гродно", region: "Гродненская область", address: "ул. Антонова, 10, Гродно",
    coordinates: [53.675500, 23.841900], website: "https://www.alean.ru/hotels/belarus/grodnenskaya_oblast/grodno/semashko_gostinitsa/",
    sourceName: "Гостиница «Семашко»", photoPageUrl: "https://www.alean.ru/hotels/belarus/grodnenskaya_oblast/grodno/semashko_gostinitsa/", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "city-hotel", "spa"], priority: "regional",
  },
  {
    id: "lodging-zamkovy-park-hotel-gomel",
    name: "Парк-отель «Замковый»",
    description: "Отель в стилистике замка рядом с Гомельским дворцово-парковым ансамблем и берегом Сожа. Дополняет слой необычного исторического и тематического размещения.",
    city: "Гомель", region: "Гомельская область", address: "ул. Гагарина, 6, Гомель",
    coordinates: [52.418846, 31.010672], website: "https://zamkogomel.broni.travel/", sourceName: "Парк-отель «Замковый»",
    photoPageUrl: "https://zamkogomel.broni.travel/", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "castle-style", "historic-stay", "interesting-stay"], priority: "regional",
  },
  {
    id: "lodging-chisto-hotel-gomel",
    name: "«Чисто Отель»",
    description: "Городской отель в Гомеле в составе комплекса «Чисто», с круглосуточной стойкой и дополнительной wellness-инфраструктурой.",
    city: "Гомель", region: "Гомельская область", address: "ул. Братьев Лизюковых, 4А, Гомель",
    coordinates: [52.404420, 30.960257], website: "https://4isto.by/", phone: "+375 29 173-73-73", email: "hotel@4isto.by",
    sourceName: "Чисто Отель", photoPageUrl: "https://4isto.by/", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "city-hotel", "spa"], priority: "regional",
  },
  {
    id: "lodging-nad-pripyatyu-lyaskovichi",
    name: "Гостиничный комплекс «Над Припятью»",
    description: "Гостиничный комплекс в Лясковичах в сердце Национального парка «Припятский», рядом с музеем природы и туристической инфраструктурой парка.",
    city: "Лясковичи", region: "Гомельская область", address: "ул. Александры Глушко, 5А, аг. Лясковичи",
    coordinates: [52.115926, 28.160792], website: "https://www.npp.by/", phone: "+375 44 553-20-95", sourceName: "Национальный парк «Припятский» / «Над Припятью»",
    photoPageUrl: "https://www.orfey.net/hotels/hotel-1725988752/", workingHours: "Круглосуточное проживание; услуги комплекса по расписанию",
    sourceTags: ["lodging", "hotel", "national-park", "eco-lodge", "pripyatsky"], priority: "regional",
  },
  {
    id: "lodging-atrium-mogilev",
    name: "Отель «Атриум»",
    description: "Современный отель в центре Могилёва в составе многофункционального комплекса с ресторанами, SPA, фитнесом и деловой инфраструктурой.",
    city: "Могилёв", region: "Могилёвская область", address: "ул. Первомайская, 57, Могилёв",
    coordinates: [53.904119, 30.339449], website: "https://www.belarushotels.by/ru/hotels/mogilev/atrium", phone: "+375 33 337 79 97",
    sourceName: "Belarushotels.by — Atrium", photoPageUrl: "https://www.belarushotels.by/ru/hotels/mogilev/atrium", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "city-hotel", "spa"], priority: "regional",
  },
  {
    id: "lodging-gubernskaya-mogilev",
    name: "Гостиница «Губернская»",
    description: "Гостиница на исторической пешеходной улице в центре Могилёва, рядом с основными городскими достопримечательностями.",
    city: "Могилёв", region: "Могилёвская область", address: "ул. Ленинская, 56, Могилёв",
    coordinates: [53.905100, 30.343300], website: "https://gubmogilev.broni.travel/", sourceName: "Гостиница «Губернская»",
    photoPageUrl: "https://gubmogilev.broni.travel/", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "city-hotel", "historic-centre"], priority: "regional",
  },
  {
    id: "lodging-eridan-vitebsk",
    name: "Отель «Эридан»",
    description: "Отель в исторической части Витебска на левом берегу Западной Двины, с ресторанной и деловой инфраструктурой.",
    city: "Витебск", region: "Витебская область", address: "ул. Советская, 21/17, Витебск",
    coordinates: [55.199486, 30.205301], website: "https://erivitebsk.broni.travel/", phone: "+375 212 60 44 99", sourceName: "Отель «Эридан»",
    photoPageUrl: "https://erivitebsk.broni.travel/", workingHours: "Круглосуточно",
    sourceTags: ["lodging", "hotel", "city-hotel"], priority: "regional",
  },
];

const BATCH_15_NON_LODGING = new Set([
  "yahta-by-yacht-club-minsk-sea",
  "dukorskiy-mayontak-dukora-minsk-region",
]);

const BATCH_15_ADDRESS: Record<string, string> = {
  "krasny-bor-country-complex-dobroplesy-vitebsk-region": "д. Доброплесы, Верхнедвинский район, Витебская область",
  "tri-medvedya-country-club-ustye-vitebsk-region": "д. Устье, Браславский район, Витебская область",
  "versal-park-hotel-sergeevichi-minsk-region": "д. Сергеевичи, Пуховичский район, Минская область",
  "shishki-country-complex-zagorshchina-minsk-region": "д. Загорщина, Узденский район, Минская область",
  "braslaw-lakes-hotel-braslav-vitebsk-region": "ул. Ленинская, 53, Браслав",
  "isloch-park-rakov-minsk-region": "район г.п. Раков, Воложинский район, Минская область",
  "royal-hall-estate-chudenichi-minsk-region": "д. Чуденичи, Логойский район, Минская область",
  "festivalny-country-club-orlovshchina-minsk-region": "хутор Орловщина, Воложинский район, Минская область",
  "drozdy-club-zhdanovichi-minsk-region": "район Ждановичей, Минский район, Минская область",
  "robinson-club-zhdanovichi-minsk-region": "район Ждановичей, Минский район, Минская область",
  "vesta-country-hotel-complex-dzerzhinsk-minsk-region": "Дзержинский район, 319-й км трассы М1, Минская область",
  "green-park-hotel-spa-smolevichi-minsk-region": "Смолевичский район, 388-й км трассы М1/E30, Минская область",
  "forum-hotel-complex-kryzhovka-minsk-region": "д. Крыжовка, Минский район, Минская область",
  "siabry-country-complex-semkovo-minsk-region": "аг. Сёмково, Минский район, Минская область",
  "na-tom-beregu-park-hotel-minsk": "район водохранилища Дрозды, Минск",
  "mayontak-ptich-volkovichi-minsk-region": "д. Волковичи, Минский район, Минская область",
  "ratomka-recreation-base-minsk-region": "аг. Ратомка, Минский район, Минская область",
  "vyachorki-sport-wellness-complex-okolitsa-minsk-region": "д. Околица, Минский район, Минская область",
  "zhukov-lug-recreation-base-minsk-region": "д. Жуков Луг, Минский район, Минская область",
  "villa-rada-radoshkovichi-minsk-region": "район г.п. Радошковичи, Молодечненский район, Минская область",
  "prudovoe-recreation-base-zadomlya-minsk-region": "д. Задомля, Смолевичский район, Минская область",
};

const CURATED_COUNTRY_LODGING: V10LodgingEntry[] = ATTRACTIONS_BATCH_15_COUNTRY_COMPLEXES
  .flatMap((item): V10LodgingEntry[] => {
    if (BATCH_15_NON_LODGING.has(item.id)) return [];

    // A public lodging card must have a stable source URL. Some legacy seed
    // entries type this field as optional, so skip an unverified row instead
    // of coercing undefined into the canonical catalog.
    const sourceUrl = item.sourceImageUrl?.trim();
    if (!sourceUrl) return [];

    return [{
      id: item.id,
      name: item.name,
      description: item.description,
      city: item.city,
      region: item.region,
      address: BATCH_15_ADDRESS[item.id] ?? `${item.city}, ${item.region}`,
      coordinates: item.coordinates,
      website: sourceUrl,
      sourceName: item.imageSource || "Проверенный источник объекта",
      photoPageUrl: sourceUrl,
      photoUrl: item.image,
      workingHours: item.workingHours || "Уточнять перед бронированием",
      sourceTags: ["lodging", "accommodation", "country-stay", "interesting-stay", ...(item.tags ?? []).slice(0, 8)],
      priority: "curated",
    }];
  });

/**
 * V10 coverage inventory. It intentionally combines:
 *  - the five lodging objects explicitly requested by the customer;
 *  - strong regional hotels around all six oblasts;
 *  - an already researched country-complex layer from the project seed.
 *
 * Rates remain dynamic and are not hard-coded. Coordinates/address/provenance
 * are stable card attributes and are stored in the canonical catalog.
 */
export const V10_LODGING_REGISTRY: V10LodgingEntry[] = [
  ...REQUIRED_LODGING,
  ...REGIONAL_LODGING,
  ...CURATED_COUNTRY_LODGING,
];

// Backwards-compatible export for V9 scripts that may still be invoked manually.
export const V9_LODGING_REGISTRY = REQUIRED_LODGING;
