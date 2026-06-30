import type { Attraction } from "./attractionTypes.js";

/**
 * Batch 15 — Загородные комплексы Беларуси.
 *
 * Source list: IncomeIn research page "Туризм и загородные комплексы Беларуси".
 * The non-POI row "Загородные комплексы в радиусе 30 км от МКАД" is intentionally excluded.
 *
 * All records have real direct image URLs.
 * No placeholders and no logo-only images are used.
 * Commercial venues are marked `needs-review` because prices, hours and availability are dynamic.
 */

type CountryComplexSubcategory =
  | "country-complex"
  | "park-hotel"
  | "spa-hotel"
  | "yacht-club"
  | "museum-complex"
  | "recreation-base"
  | "sport-wellness-complex";

type CountryComplexInput = {
  id: string;
  sourceIndex: number;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  coordinates: [number, number];
  city: string;
  region: string;
  subcategory: CountryComplexSubcategory;
  tags: string[];
  rating: number;
  image: string;
  sourceImageUrl: string;
  imageTitle: string;
  imageSource: string;
  imageSearchQuery: string;
  workingHours: string;
};

const countryComplex = (input: CountryComplexInput): Attraction => ({
  id: input.id,
  sourceIndex: input.sourceIndex,
  sourceBatch: 15,

  name: input.name,
  nameEn: input.nameEn,
  description: input.description,
  descriptionEn: input.descriptionEn,
  coordinates: input.coordinates,

  category: "active-recreation",
  subcategory: input.subcategory,
  appGroup: "entertainment",
  ragCategory: "entertainment",
  tags: [
    ...input.tags,
    "загородный комплекс",
    "отдых за городом",
    "коттеджи",
    "мероприятия",
    "Беларусь",
  ],

  city: input.city,
  region: input.region,
  country: "Беларусь",

  rating: input.rating,
  estimatedTime: "полдня-день",
  entryFee: null,

  image: input.image,
  sourceImageUrl: input.sourceImageUrl,
  imageTitle: input.imageTitle,
  imageSource: input.imageSource,
  imageSearchQuery: input.imageSearchQuery,

  workingHours: input.workingHours,
  bestSeason: "Круглый год; лето и тёплые выходные — высокий сезон",

  verified: true,
  reviewStatus: "needs-review",
  sourceRecovery: "prior-research",
  lastVerifiedAt: "2026-06-30",
});

export const ATTRACTIONS_BATCH_15_COUNTRY_COMPLEXES: Attraction[] = [
  countryComplex({
    id: "krasny-bor-country-complex-dobroplesy-vitebsk-region",
    sourceIndex: 1,
    name: "Туристический комплекс «Красный Бор»",
    nameEn: "Krasny Bor Tourist Complex",
    description:
      "Премиальный туристический комплекс в деревне Доброплесы Верхнедвинского района на берегу лесного озера. Подходит для отдыха на природе, рыбалки, охоты, пляжного отдыха, семейных и корпоративных поездок.",
    descriptionEn:
      "A premium tourist complex in Dobroplesy, Verkhnyadzvinsk District, on the shore of a forest lake. It suits nature stays, fishing, hunting, beach leisure, family trips and corporate retreats.",
    coordinates: [55.991405, 28.454388],
    city: "Доброплесы",
    region: "Витебская область",
    subcategory: "country-complex",
    tags: ["Красный Бор", "Доброплесы", "Верхнедвинский район", "рыбалка", "охота", "лес", "озеро", "пляж"],
    rating: 4.8,
    image: "https://krasniybor.by/local/images/main-banner.webp",
    sourceImageUrl: "https://krasniybor.by/",
    imageTitle: "Туристический комплекс «Красный Бор» — главный баннер",
    imageSource: "Официальный сайт «Красный Бор»",
    imageSearchQuery: "Туристический комплекс Красный Бор Доброплесы",
    workingHours: "Ресепшен: ежедневно 08:00-23:00",
  }),

  countryComplex({
    id: "tri-medvedya-country-club-ustye-vitebsk-region",
    sourceIndex: 2,
    name: "Загородный клуб «Три Медведя»",
    nameEn: "Tri Medvedya Country Club",
    description:
      "Загородный клуб в деревне Устье на территории национального парка «Браславские озёра», у озера Богинское и реки Дрисвята. В комплексе есть проживание, ресторан, беседки, площадки для мероприятий, отдых на воде и активные программы.",
    descriptionEn:
      "A country club in Ustye within Braslav Lakes National Park, by Lake Boginskoye and the Drisvyata River. It offers accommodation, a restaurant, gazebos, event areas, water recreation and active programmes.",
    coordinates: [55.378195, 26.821214],
    city: "Устье",
    region: "Витебская область",
    subcategory: "country-complex",
    tags: ["Три Медведя", "Браславские озёра", "Устье", "озеро Богинское", "Дрисвята", "отдых на воде"],
    rating: 4.7,
    image: "https://3mishki.by/wp-content/uploads/2019/03/20240517_202420_1737-394x394.jpeg",
    sourceImageUrl: "https://3mishki.by/",
    imageTitle: "Территория загородного клуба «Три Медведя»",
    imageSource: "Официальный сайт «Три Медведя»",
    imageSearchQuery: "Загородный клуб Три Медведя Устье Браслав",
    workingHours: "Уточнять перед бронированием",
  }),

  countryComplex({
    id: "versal-park-hotel-sergeevichi-minsk-region",
    sourceIndex: 3,
    name: "Парк-отель «Версаль»",
    nameEn: "Versal Park Hotel",
    description:
      "Парк-отель в деревне Сергеевичи Пуховичского района. На территории есть парк, гостиничные номера, коттеджи, ресторанные и банкетные площадки для отдыха, свадеб и мероприятий.",
    descriptionEn:
      "A park hotel in Sergeevichi, Pukhavichy District. The grounds include a park, rooms, cottages, restaurant and banquet areas for leisure, weddings and events.",
    coordinates: [53.499637, 27.747592],
    city: "Сергеевичи",
    region: "Минская область",
    subcategory: "park-hotel",
    tags: ["Версаль", "Парк-отель Версаль", "Пуховичский район", "Сергеевичи", "коттеджи", "банкет"],
    rating: 4.6,
    image: "https://bestbelarus.by/upload/iblock/9c0/pn4n4q9zml4wzy065fozlozesldfea37.png",
    sourceImageUrl: "https://versal-park.by/",
    imageTitle: "Парк-отель «Версаль»",
    imageSource: "BestBelarus / официальный объект",
    imageSearchQuery: "Парк-отель Версаль Сергеевичи Пуховичский район",
    workingHours: "Парк: ежедневно 10:00-18:00; проживание и мероприятия — по бронированию",
  }),

  countryComplex({
    id: "shishki-country-complex-zagorshchina-minsk-region",
    sourceIndex: 4,
    name: "Загородный комплекс «Шишки»",
    nameEn: "Shishki Country Complex",
    description:
      "Загородный комплекс в деревне Загорщина Узденского района, примерно в 60 км от Минска. Комплекс расположен в сосновом лесу у лесного озера и предлагает номера, домики, ресторан, баню и активный отдых.",
    descriptionEn:
      "A country complex in Zagorshchina, Uzda District, about 60 km from Minsk. Set in a pine forest by a forest lake, it offers rooms, houses, a restaurant, sauna and active recreation.",
    coordinates: [53.412678, 27.387478],
    city: "Загорщина",
    region: "Минская область",
    subcategory: "country-complex",
    tags: ["Шишки", "Узденский район", "Загорщина", "лесное озеро", "баня", "активный отдых"],
    rating: 4.7,
    image: "https://shishki.info/local/templates/Shishki2025/images/main/about-img.webp",
    sourceImageUrl: "https://shishki.info/",
    imageTitle: "Домик в загородном комплексе «Шишки»",
    imageSource: "Официальный сайт «Шишки»",
    imageSearchQuery: "Загородный комплекс Шишки Загорщина",
    workingHours: "Комплекс круглосуточно; бронирование Пн-Пт 09:00-18:00",
  }),

  countryComplex({
    id: "braslaw-lakes-hotel-braslav-vitebsk-region",
    sourceIndex: 5,
    name: "Braslaw Lakes Hotel",
    nameEn: "Braslaw Lakes Hotel",
    description:
      "Отель на берегу озера в Браславе, с собственным песчаным пляжем, пирсами, рестораном и инфраструктурой для отдыха на Браславских озёрах.",
    descriptionEn:
      "A lakeside hotel in Braslav with a private sandy beach, piers, restaurant and infrastructure for visiting the Braslav Lakes.",
    coordinates: [55.633072, 27.052058],
    city: "Браслав",
    region: "Витебская область",
    subcategory: "park-hotel",
    tags: ["Braslaw Lakes Hotel", "Браслав", "Браславские озёра", "пляж", "пирс", "озеро"],
    rating: 4.7,
    image: "https://blh.by/wp-content/uploads/2015/04/IMG_4288-1024x683.jpg",
    sourceImageUrl: "https://blh.by/kontaktyi/",
    imageTitle: "Braslaw Lakes Hotel у озера",
    imageSource: "Официальный сайт Braslaw Lakes Hotel",
    imageSearchQuery: "Braslaw Lakes Hotel Браслав Ленинская 53",
    workingHours: "Круглосуточно",
  }),

  countryComplex({
    id: "isloch-park-rakov-minsk-region",
    sourceIndex: 6,
    name: "Оздоровительный комплекс «Ислочь-Парк»",
    nameEn: "Isloch Park Wellness Complex",
    description:
      "Оздоровительный комплекс возле Ракова, примерно в 30 км от Минска, в сосновом лесу. На территории есть размещение, гостевые дома, водно-термальная зона, SPA и площадки для отдыха.",
    descriptionEn:
      "A wellness complex near Rakov, about 30 km from Minsk, set in a pine forest. It includes accommodation, guest houses, a water-thermal zone, spa facilities and leisure areas.",
    coordinates: [53.97728, 27.013191],
    city: "Раков",
    region: "Минская область",
    subcategory: "spa-hotel",
    tags: ["Ислочь-Парк", "Раков", "SPA", "аквазона", "оздоровительный комплекс", "сосновый лес"],
    rating: 4.7,
    image: "https://i-park.by/upload/iblock/b78/b7894003068dda84a9ba587f89717364.jpg",
    sourceImageUrl: "https://i-park.by/contacts/",
    imageTitle: "Оздоровительный комплекс «Ислочь-Парк»",
    imageSource: "Официальный сайт «Ислочь-Парк»",
    imageSearchQuery: "Ислочь-Парк Раков координаты",
    workingHours: "09:00-23:00",
  }),

  countryComplex({
    id: "royal-hall-estate-chudenichi-minsk-region",
    sourceIndex: 7,
    name: "Усадьба Royal Hall",
    nameEn: "Royal Hall Estate",
    description:
      "Загородная усадьба в деревне Чуденичи Логойского района. Комплекс ориентирован на проживание, банкетные мероприятия, свадьбы, корпоративные и деловые события.",
    descriptionEn:
      "A country estate in Chudenichi, Lahoysk District. The complex is focused on accommodation, banquets, weddings, corporate and business events.",
    coordinates: [54.138, 27.792],
    city: "Чуденичи",
    region: "Минская область",
    subcategory: "country-complex",
    tags: ["Royal Hall", "Роял Холл", "Чуденичи", "банкет", "свадьбы", "мероприятия"],
    rating: 4.5,
    image: "https://cdn.worldota.net/t/640x400/content/5d/45/5d4527cb4f3575eb99963fe3e82ac13f56edd1af.jpeg",
    sourceImageUrl: "https://ostrovok.ru/hotel/belarus/chudenichi/mid8699599/usadba_royal_hall/",
    imageTitle: "Интерьер усадьбы Royal Hall",
    imageSource: "Ostrovok / Royal Hall property listing",
    imageSearchQuery: "Royal Hall Чуденичи Лесная 2А",
    workingHours: "Уточнять перед бронированием",
  }),

  countryComplex({
    id: "festivalny-country-club-orlovshchina-minsk-region",
    sourceIndex: 8,
    name: "Загородный клуб «Фестивальный»",
    nameEn: "Festivalny Country Club",
    description:
      "Крупный загородный клуб в Воложинском районе на хуторе Орловщина. Подходит для корпоративов, тимбилдингов, свадеб, банкетов, активного отдыха и размещения гостей.",
    descriptionEn:
      "A large country club in Volozhin District at Orlovshchina. It suits corporate events, team-building, weddings, banquets, active recreation and guest accommodation.",
    coordinates: [54.001278, 27.029049],
    city: "Орловщина",
    region: "Минская область",
    subcategory: "country-complex",
    tags: ["Фестивальный", "Орловщина", "Воложинский район", "тимбилдинг", "банкет", "корпоратив"],
    rating: 4.5,
    image: "https://bestbelarus.by/upload/iblock/152/15286fec4e9509d20f32e29d38f182fe.jpg",
    sourceImageUrl: "https://bestbelarus.by/services/tourist-complexes/zagorodnyy-klub-festivalnyy/",
    imageTitle: "Гостевой дом в загородном клубе «Фестивальный»",
    imageSource: "BestBelarus",
    imageSearchQuery: "Загородный клуб Фестивальный Орловщина",
    workingHours: "Круглосуточно",
  }),

  countryComplex({
    id: "drozdy-club-zhdanovichi-minsk-region",
    sourceIndex: 9,
    name: "Дрозды Клуб",
    nameEn: "Drozdy Club",
    description:
      "Ресторанно-гостиничный комплекс у МКАД в районе Ждановичей. Включает ресторан, отель, SPA и площадки для семейных, деловых и праздничных мероприятий.",
    descriptionEn:
      "A restaurant and hotel complex near the Minsk Ring Road by Zhdanovichi. It includes a restaurant, hotel, spa and spaces for family, business and celebration events.",
    coordinates: [53.954875, 27.447278],
    city: "Ждановичи",
    region: "Минская область",
    subcategory: "spa-hotel",
    tags: ["Дрозды Клуб", "Ждановичи", "SPA", "отель", "ресторан", "МКАД"],
    rating: 4.6,
    image: "https://drozdy-club.by/Burgon-5.jpg",
    sourceImageUrl: "https://drozdy-club.by/kontaktyi/",
    imageTitle: "Дрозды Клуб",
    imageSource: "Официальный сайт «Дрозды Клуб»",
    imageSearchQuery: "Дрозды Клуб Ждановичи 38",
    workingHours: "Отель и SPA круглосуточно; ресторан по расписанию",
  }),

  countryComplex({
    id: "robinson-club-zhdanovichi-minsk-region",
    sourceIndex: 10,
    name: "Robinson Club",
    nameEn: "Robinson Club",
    description:
      "Загородный клуб на берегу Минского моря, примерно в 7 км от Минска. Объединяет гостиничный формат, ресторан-клуб, коттеджи, SPA, летние площадки и event-инфраструктуру.",
    descriptionEn:
      "A country club on the shore of the Minsk Sea, about 7 km from Minsk. It combines hotel-style accommodation, a restaurant-club, cottages, spa facilities, summer areas and event infrastructure.",
    coordinates: [53.951653, 27.338281],
    city: "Ждановичи",
    region: "Минская область",
    subcategory: "country-complex",
    tags: ["Robinson Club", "Робинсон Клуб", "Минское море", "коттеджи", "ресторан", "SPA", "event"],
    rating: 4.7,
    image: "https://ms1.relax.by/imagesv1/0107b157ac9900f905b1d6c4e89469d7/resize/w%3D250%2Ch%3D82%2Cq%3D94/catalog_place_photo_default/2a/c0/62/2ac062ed1c29ed25da2cbebeaf0e29c9.jpg",
    sourceImageUrl: "https://robinson.relax.by/",
    imageTitle: "Robinson Club",
    imageSource: "Relax.by / Robinson Club listing",
    imageSearchQuery: "Robinson Club Ждановичский сельсовет 16/1",
    workingHours: "Круглосуточно; ресторан и SPA по расписанию",
  }),

  countryComplex({
    id: "vesta-country-hotel-complex-dzerzhinsk-minsk-region",
    sourceIndex: 11,
    name: "Загородный гостиничный комплекс «Веста»",
    nameEn: "Vesta Country Hotel Complex",
    description:
      "Санаторий и загородный гостиничный комплекс в Дзержинском районе на трассе М1. Предлагает гостиничное размещение, медицинские услуги, SPA/Wellness, спорт, рестораны и отдых у озёрно-лесного ландшафта.",
    descriptionEn:
      "A sanatorium and country hotel complex in Dzyarzhynsk District on the M1 highway. It offers accommodation, medical services, spa/wellness, sports, restaurants and recreation in a lake-and-forest setting.",
    coordinates: [53.662483, 27.140983],
    city: "Дзержинск",
    region: "Минская область",
    subcategory: "spa-hotel",
    tags: ["Веста", "Westa", "Дзержинский район", "SPA", "санаторий", "М1"],
    rating: 4.7,
    image: "https://westa.by/upload/medialibrary/891/DSC_2751.jpg",
    sourceImageUrl: "https://westa.by/",
    imageTitle: "Загородный гостиничный комплекс «Веста»",
    imageSource: "Официальный сайт «Веста»",
    imageSearchQuery: "Санаторий и загородный комплекс Веста М1 319 км",
    workingHours: "Круглосуточно",
  }),

  countryComplex({
    id: "green-park-hotel-spa-smolevichi-minsk-region",
    sourceIndex: 12,
    name: "Green Park Hotel & Spa",
    nameEn: "Green Park Hotel & Spa",
    description:
      "Гостиничный комплекс Green Park Conference & Spa Hotel в Смолевичском районе, на 388 км трассы M1/E30 у пересечения с M2. Включает отель, коттеджи, ресторан, SPA с бассейном, конференц-залы и зоны отдыха.",
    descriptionEn:
      "Green Park Conference & Spa Hotel in Smolevichi District, at the 388th km of the M1/E30 near the M2 junction. It includes a hotel, cottages, restaurant, spa with pool, conference halls and leisure areas.",
    coordinates: [53.948417, 27.981806],
    city: "Смолевичи",
    region: "Минская область",
    subcategory: "spa-hotel",
    tags: ["Green Park", "Green Park Hotel", "Смолевичи", "SPA", "конференции", "M1", "M2"],
    rating: 4.6,
    image: "https://greenparkhotel.by/assets/cache/images/dji_0087-320x240-fdd.png",
    sourceImageUrl: "https://greenparkhotel.by/ru/contacts.html",
    imageTitle: "Green Park Hotel с высоты",
    imageSource: "Официальный сайт Green Park Hotel",
    imageSearchQuery: "Green Park Conference Spa Hotel 388 км M1",
    workingHours: "Круглосуточно",
  }),

  countryComplex({
    id: "forum-hotel-complex-kryzhovka-minsk-region",
    sourceIndex: 13,
    name: "Комплекс «Форум»",
    nameEn: "Forum Hotel Complex",
    description:
      "Гостинично-оздоровительный комплекс в районе деревни Крыжовка Минского района, в сосновом лесу недалеко от Минского моря. Подходит для проживания, конференций, семинаров, деловых мероприятий и загородного отдыха.",
    descriptionEn:
      "A hotel and wellness complex near Kryzhovka in Minsk District, set in a pine forest near the Minsk Sea. It suits accommodation, conferences, seminars, business events and countryside recreation.",
    coordinates: [53.9472, 27.3062],
    city: "Крыжовка",
    region: "Минская область",
    subcategory: "sport-wellness-complex",
    tags: ["Форум", "Крыжовка", "гостиничный комплекс", "конференции", "оздоровительный центр", "Минское море"],
    rating: 4.4,
    image: "https://www.multitour.ru/files/imgs/hotel_13472_d868f5595ac9f7fe177d4267d8e2a9f8.jpg",
    sourceImageUrl: "https://www.multitour.ru/hotel/belarus/minskaya-oblast/forum-ok/",
    imageTitle: "Гостинично-оздоровительный комплекс «Форум»",
    imageSource: "Мультитур / объект «Форум ОК»",
    imageSearchQuery: "Комплекс Форум Крыжовка Минский район",
    workingHours: "Круглогодично; перед поездкой проверить статус объекта",
  }),

  countryComplex({
    id: "siabry-country-complex-semkovo-minsk-region",
    sourceIndex: 14,
    name: "Клуб «Сябры»",
    nameEn: "Siabry Country Complex",
    description:
      "Загородная база отдыха в агрогородке Сёмково рядом с Минском. Предлагает размещение, ресторан, SPA, активный отдых, банкетные площадки и программы для семейных и корпоративных поездок.",
    descriptionEn:
      "A countryside recreation base in Semkovo near Minsk. It offers accommodation, restaurant, spa, active recreation, banquet areas and programmes for family and corporate trips.",
    coordinates: [54.0046, 27.4368],
    city: "Сёмково",
    region: "Минская область",
    subcategory: "recreation-base",
    tags: ["Сябры", "Сёмково", "база отдыха", "SPA", "банкет", "загородный отдых"],
    rating: 4.6,
    image: "https://siabry.by/uploads/App/Entity/Banner/35489fcbc12fd860f8dc828e2a7115f0a2acd185.jpeg",
    sourceImageUrl: "https://siabry.by/",
    imageTitle: "Клуб «Сябры»",
    imageSource: "Официальный сайт «Сябры»",
    imageSearchQuery: "База отдыха Сябры Сёмково Садовая 95",
    workingHours: "Гостиница круглосуточно; ресторан и SPA по расписанию",
  }),

  countryComplex({
    id: "na-tom-beregu-park-hotel-minsk",
    sourceIndex: 15,
    name: "Парк-отель «На том берегу»",
    nameEn: "Na Tom Beregu Park Hotel",
    description:
      "Парк-отель на берегу водохранилища Дрозды в Минске. Комплекс расположен в лесопарковой зоне и включает отдельные домики, кафе, беседки, водные активности и зоны отдыха.",
    descriptionEn:
      "A park hotel on the shore of the Drozdy Reservoir in Minsk. Set in a forest-park area, it includes separate houses, a café, gazebos, water activities and leisure areas.",
    coordinates: [53.95718, 27.460878],
    city: "Минск",
    region: "г. Минск",
    subcategory: "park-hotel",
    tags: ["На том берегу", "Дрозды", "парк-отель", "домики", "водохранилище", "Минск"],
    rating: 4.6,
    image: "https://natomberegu.by/upload/resize_cache/iblock/8fd/720_360_2619711fa078991f0a23d032687646b21/t44tvb9l9qo29gw3sv39jjgvw5uktgj3.jpg",
    sourceImageUrl: "https://natomberegu.by/",
    imageTitle: "Парк-отель «На том берегу»",
    imageSource: "Официальный сайт «На том берегу»",
    imageSearchQuery: "Парк-отель На том берегу Минск МКАД 286",
    workingHours: "Уточнять перед бронированием",
  }),

  countryComplex({
    id: "yahta-by-yacht-club-minsk-sea",
    sourceIndex: 16,
    name: "Загородный комплекс Яхт-клуб Yahta.by",
    nameEn: "Yahta.by Yacht Club",
    description:
      "Яхт-клуб на Минском море у причала Robinson Club в Ждановичах. Формат подходит для прогулок на яхтах, романтических поездок, праздников на воде, корпоративных выездов и летнего активного отдыха.",
    descriptionEn:
      "A yacht club on the Minsk Sea at the Robinson Club pier in Zhdanovichi. It suits yacht trips, romantic outings, celebrations on the water, corporate events and summer active recreation.",
    coordinates: [53.9518, 27.3359],
    city: "Ждановичи",
    region: "Минская область",
    subcategory: "yacht-club",
    tags: ["Yahta.by", "Яхта.бай", "яхт-клуб", "Минское море", "Robinson Club", "яхты"],
    rating: 4.4,
    image: "https://robins.by/upload/medialibrary/eac/eac230ef83f3852ecddc15181fd51de5.jpg",
    sourceImageUrl: "https://robins.by/prokat/",
    imageTitle: "Яхта на Минском море у Robinson Club",
    imageSource: "Официальный сайт Robinson Club; изображение яхтинга у того же причала",
    imageSearchQuery: "Яхтклуб Yahta.by Ждановичский сельсовет 16/1",
    workingHours: "Сезонно; по предварительному бронированию",
  }),

  countryComplex({
    id: "dukorskiy-mayontak-dukora-minsk-region",
    sourceIndex: 17,
    name: "Музейный комплекс «Дукорский маёнтак»",
    nameEn: "Dukorskiy Mayontak Museum Complex",
    description:
      "Музейно-развлекательный комплекс в агрогородке Дукора, посвящённый шляхетской культуре. На территории есть экскурсии, исторические программы, перевёрнутый дом, зоосад, верёвочный городок, ремесленные мастерские и зоны отдыха.",
    descriptionEn:
      "A museum and recreation complex in Dukora dedicated to noble culture. It offers tours, historical programmes, an upside-down house, animal area, rope course, craft workshops and leisure zones.",
    coordinates: [53.674811, 27.965707],
    city: "Дукора",
    region: "Минская область",
    subcategory: "museum-complex",
    tags: ["Дукорский маёнтак", "Дукора", "музейный комплекс", "шляхетская культура", "семейный отдых"],
    rating: 4.7,
    image: "https://bestbelarus.by/upload/resize_cache/iblock/7cb/0_510_2a18e1f56f4eaac9195ab4f8530310a0f/7cba57380bf7fdb5905304c3c85753b6.jpg",
    sourceImageUrl: "https://dukora.by/",
    imageTitle: "Дукорский маёнтак",
    imageSource: "BestBelarus / официальный объект",
    imageSearchQuery: "Дукорский маёнтак Дукора Школьная 15",
    workingHours: "Сезонный график; уточнять перед поездкой",
  }),

  countryComplex({
    id: "mayontak-ptich-volkovichi-minsk-region",
    sourceIndex: 18,
    name: "Маёнтак Птичь",
    nameEn: "Mayontak Ptich",
    description:
      "Загородный гостинично-ресторанный комплекс в деревне Волковичи рядом с Минском. Подходит для проживания, ресторанного отдыха, банкетов, праздников и короткого отдыха у воды.",
    descriptionEn:
      "A countryside hotel and restaurant complex in Volkovichi near Minsk. It suits accommodation, restaurant visits, banquets, celebrations and short waterside leisure.",
    coordinates: [53.80973, 27.397716],
    city: "Волковичи",
    region: "Минская область",
    subcategory: "country-complex",
    tags: ["Маёнтак Птичь", "Птичь", "Волковичи", "банкет", "загородный ресторан", "озеро"],
    rating: 4.6,
    image: "https://cdn.worldota.net/t/640x400/extranet/85/e2/85e2227f38b2cb591ee90c634ad3738410c06982.jpeg",
    sourceImageUrl: "https://ostrovok.ru/hotel/belarus/volkovichi/mid10523746/ptich_hotel/",
    imageTitle: "Маёнтак Птичь у воды",
    imageSource: "Ostrovok / Ptich Hotel listing",
    imageSearchQuery: "Маёнтак Птичь Волковичи Поселковая 1А",
    workingHours: "12:00-01:00",
  }),

  countryComplex({
    id: "ratomka-recreation-base-minsk-region",
    sourceIndex: 19,
    name: "Загородный комплекс «Ратомка»",
    nameEn: "Ratomka Recreation Base",
    description:
      "База отдыха ФПБ «Ратомка» возле Минского моря, в нескольких километрах от Минска. Предлагает размещение, коттеджи, спортивно-оздоровительные услуги, банкетные площадки и отдых у воды.",
    descriptionEn:
      "The FPB Ratomka recreation base near the Minsk Sea, a few kilometres from Minsk. It offers accommodation, cottages, sport-wellness services, banquet facilities and waterside leisure.",
    coordinates: [53.948623, 27.367346],
    city: "Ратомка",
    region: "Минская область",
    subcategory: "recreation-base",
    tags: ["Ратомка", "Минское море", "база отдыха", "коттеджи", "спорт", "терраса"],
    rating: 4.5,
    image: "https://www.ratomka.by/assets/components/phpthumbof/cache/_viber_2025-06-13_15-25-49-638.7fd77cfa419099cdc1e682b3532cf7241.jpg",
    sourceImageUrl: "https://www.ratomka.by/",
    imageTitle: "Терраса комплекса «Ратомка»",
    imageSource: "Официальный сайт «Ратомка»",
    imageSearchQuery: "База отдыха Ратомка Ждановичский сельсовет 60",
    workingHours: "Ресепшен круглосуточно; SPA/бар по расписанию",
  }),

  countryComplex({
    id: "vyachorki-sport-wellness-complex-okolitsa-minsk-region",
    sourceIndex: 20,
    name: "Физкультурно-оздоровительный комплекс «Вячоркі»",
    nameEn: "Vyachorki Sport and Wellness Complex",
    description:
      "Физкультурно-оздоровительный комплекс в деревне Околица рядом с Раубичами. Подходит для загородного отдыха, спортивных активностей, проживания, банных услуг и семейных мероприятий.",
    descriptionEn:
      "A sport and wellness complex in Akolica near Raubichi. It suits countryside recreation, sports activities, accommodation, bathhouse services and family events.",
    coordinates: [54.060972, 27.730444],
    city: "Околица",
    region: "Минская область",
    subcategory: "sport-wellness-complex",
    tags: ["Вячоркі", "Вячорки", "Околица", "Раубичи", "спорт", "оздоровительный комплекс"],
    rating: 4.5,
    image: "https://vyachorki.by/_next/image?q=75&url=%2F_next%2Fstatic%2Fmedia%2Fabout-image.0vwl5ch7lsrex.png&w=1080",
    sourceImageUrl: "https://vyachorki.by/",
    imageTitle: "Физкультурно-оздоровительный комплекс «Вячоркі»",
    imageSource: "Официальный сайт «Вячоркі»",
    imageSearchQuery: "ФОК Вячоркі Околица Раубичи",
    workingHours: "Круглосуточно",
  }),

  countryComplex({
    id: "zhukov-lug-recreation-base-minsk-region",
    sourceIndex: 21,
    name: "База отдыха «Жуков Луг»",
    nameEn: "Zhukov Lug Recreation Base",
    description:
      "База отдыха в Минском районе у деревни Жуков Луг, примерно в 5 км по трассе М2. На территории доступны домики, беседки, банкетные залы, активные развлечения и загородные программы.",
    descriptionEn:
      "A recreation base in Minsk District near Zhukov Lug, about 5 km along the M2 highway. It offers houses, gazebos, banquet halls, active entertainment and countryside programmes.",
    coordinates: [53.991117, 27.7565],
    city: "Жуков Луг",
    region: "Минская область",
    subcategory: "recreation-base",
    tags: ["Жуков Луг", "М2", "база отдыха", "пейнтбол", "квесты", "банкет"],
    rating: 4.5,
    image: "https://jukov.by/thumb/2/A8rve8J7IwSIQSw80_5hIg/1000r1000/d/dom_11_fasad_134980.webp",
    sourceImageUrl: "https://jukov.by/contacts",
    imageTitle: "Домик на базе отдыха «Жуков Луг»",
    imageSource: "Официальный сайт «Жуков Луг»",
    imageSearchQuery: "База отдыха Жуков Луг Минский район",
    workingHours: "Звонки ежедневно 09:00-21:00; объект по бронированию",
  }),

  countryComplex({
    id: "villa-rada-radoshkovichi-minsk-region",
    sourceIndex: 22,
    name: "Комплекс «Вилла Рада»",
    nameEn: "Villa Rada Complex",
    description:
      "Комплекс-отель и ресторанная площадка у Радошковичей, рядом с трассой Р28. Подходит для загородного проживания, ресторанного отдыха, семейных поездок, свадеб и праздничных мероприятий.",
    descriptionEn:
      "A hotel and restaurant complex near Radashkovichy by the R28 road. It suits countryside stays, restaurant visits, family trips, weddings and celebrations.",
    coordinates: [54.1475, 27.2345],
    city: "Радошковичи",
    region: "Минская область",
    subcategory: "country-complex",
    tags: ["Вилла Рада", "Villa Rada", "Радошковичи", "Р28", "ресторан", "отель"],
    rating: 4.5,
    image: "https://ms1.relax.by/imagesv1/0107b157ac9900f905b1d6c4e89469d7/resize/w%3D250%2Ch%3D82%2Cq%3D94/catalog_place_photo_default/28/ed/23/28ed23d25c9e918576b2fefb8d68c8e5.jpg",
    sourceImageUrl: "https://villarada.relax.by/",
    imageTitle: "Комплекс «Вилла Рада»",
    imageSource: "Relax.by / Villa Rada listing",
    imageSearchQuery: "Вилла Рада Радошковичи 41 км Р28",
    workingHours: "Ежедневно 11:00-23:00; бронирование уточнять",
  }),

  countryComplex({
    id: "prudovoe-recreation-base-zadomlya-minsk-region",
    sourceIndex: 23,
    name: "Туристическая база «Прудовое»",
    nameEn: "Prudovoe Recreation Base",
    description:
      "База отдыха в Смолевичском районе у деревни Задомля, на берегу озера и в окружении леса. Подходит для спокойного отдыха, корпоративов, праздников, банкетов, рыбалки и проживания в гостевых домиках.",
    descriptionEn:
      "A recreation base in Smolevichi District near Zadomlya, on a lake and surrounded by forest. It suits quiet leisure, corporate events, celebrations, banquets, fishing and stays in guest houses.",
    coordinates: [54.042596, 27.857678],
    city: "Задомля",
    region: "Минская область",
    subcategory: "recreation-base",
    tags: ["Прудовое", "Задомля", "Смолевичский район", "озеро", "лес", "банкет", "рыбалка"],
    rating: 4.4,
    image: "https://www.bonus-travel.by/sites/default/files/styles/medium/public/_prudovo_baza30.jpeg?itok=v4X0qqXg",
    sourceImageUrl: "https://prudovoe.by/",
    imageTitle: "База отдыха «Прудовое»",
    imageSource: "Bonus Travel / объект «Прудовое»",
    imageSearchQuery: "База отдыха Прудовое Задомля Ваньковича 48",
    workingHours: "Круглосуточно; бронирование и мероприятия уточнять",
  }),
];

export const ATTRACTIONS_BATCH_15_COUNTRY_COMPLEXES_COUNT =
  ATTRACTIONS_BATCH_15_COUNTRY_COMPLEXES.length;