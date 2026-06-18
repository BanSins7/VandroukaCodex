export type BlogCategory = "routes" | "tips" | "culture" | "nature" | "food" | "history";

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: BlogCategory;
  tags: string[];
  author: { name: string; avatar: string; role: string };
  publishedAt: string;
  readingTime: number;
  coverImage: string;
  featured?: boolean;
}

export const CATEGORY_LABELS: Record<BlogCategory, string> = {
  routes:  "Маршруты",
  tips:    "Советы",
  culture: "Культура",
  nature:  "Природа",
  food:    "Еда",
  history: "История",
};

const SHARED_CONTENT = `Беларусь — страна, которую часто недооценивают. Между тем здесь есть всё: средневековые замки, нетронутые леса, уютные города с европейской архитектурой и невероятно гостеприимные люди. Каждый уголок страны хранит свою историю, и чтобы по-настоящему её почувствовать, нужно просто приехать.

## Как добраться и передвигаться

Самый удобный способ — личный автомобиль или аренда машины. Дороги в Беларуси в хорошем состоянии, трафик за пределами Минска минимальный. Из столицы во все крупные города ходят комфортные автобусы и поезда. Расстояния небольшие: от Минска до Бреста — около 350 км, до Гродно — 280 км, до Витебска — 270 км.

Если вы едете без машины, удобнее всего брать однодневные или двухдневные туры из Минска — они охватывают большинство популярных достопримечательностей.

## Лучшее время для поездки

Май–июнь и август–сентябрь — идеальные месяцы. Погода тёплая, зелень яркая, туристов немного. Июль жаркий, но тоже хорош для природных маршрутов. Зима в Беларуси снежная и живописная — замки в снегу выглядят особенно эффектно.

## Что взять с собой

Удобную обувь для прогулок по брусчатке и природным тропам, лёгкий дождевик (погода переменчива), наличные белорусские рубли для небольших кафе и рынков. Карты принимают везде в городах, но в сельской местности лучше иметь кэш.

## Еда и кафе

Белорусская кухня сытная и вкусная. Обязательно попробуйте драники — картофельные оладьи со сметаной, мачанку — свинину в соусе с блинами, холодник — холодный свекольный суп. В каждом городе есть уютные кафе с домашней едой по разумным ценам. Средний чек на обед — 15–25 BYN.

## Практические советы

Белорусы очень дружелюбны и охотно помогают туристам. Английский знают в городах, особенно молодёжь. В музеях и замках часто есть аудиогиды на русском и английском. Большинство достопримечательностей работают с 10:00 до 18:00, понедельник — выходной.

Планируйте маршрут заранее — некоторые объекты требуют предварительной записи или работают только в определённые дни. Vandrouka поможет составить оптимальный маршрут с учётом расстояний и времени работы.

## Итог

Беларусь — это открытие, которое ждёт вас. Страна, где история ощущается физически, природа нетронута, а люди рады гостям. Приезжайте — и вы поймёте, почему те, кто побывал здесь однажды, возвращаются снова.`;

export const BLOG_POSTS: BlogPost[] = [
  {
    id: "1",
    slug: "zamki-belarusi-marshut",
    title: "Замковый маршрут: Мир, Несвиж и Коссово за 2 дня",
    excerpt: "Три замка, 200 километров и незабываемые впечатления. Рассказываем, как спланировать идеальный уикенд по главным замкам Беларуси.",
    content: SHARED_CONTENT,
    category: "routes",
    tags: ["замки", "маршрут", "уикенд", "Мир", "Несвиж"],
    author: { name: "AI-гид", avatar: "", role: "AI-гид Vandrouka" },
    publishedAt: "2026-04-28",
    readingTime: 7,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2e/Mir_Castle_Complex_-_panoramio_%281%29.jpg/1280px-Mir_Castle_Complex_-_panoramio_%281%29.jpg",
    featured: true,
  },
  {
    id: "2",
    slug: "belovezhskaya-pushcha-guide",
    title: "Беловежская пуща: полный гид для первого визита",
    excerpt: "Зубры, вековые дубы и тишина первозданного леса. Всё, что нужно знать перед поездкой в главный природный заповедник страны.",
    content: SHARED_CONTENT,
    category: "nature",
    tags: ["природа", "заповедник", "зубры", "Беловежская пуща"],
    author: { name: "Максим Ковалёв", avatar: "", role: "Редактор" },
    publishedAt: "2026-04-15",
    readingTime: 9,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3e/Belovezhskaya_Pushcha_National_Park.jpg/1280px-Belovezhskaya_Pushcha_National_Park.jpg",
    featured: true,
  },
  {
    id: "3",
    slug: "minsk-za-odin-den",
    title: "Минск за один день: маршрут для тех, кто торопится",
    excerpt: "Проспект Независимости, Троицкое предместье, Национальная библиотека и лучшие кафе — успеть всё за 8 часов реально.",
    content: SHARED_CONTENT,
    category: "routes",
    tags: ["Минск", "маршрут", "один день", "столица"],
    author: { name: "AI-гид", avatar: "", role: "AI-гид Vandrouka" },
    publishedAt: "2026-04-10",
    readingTime: 5,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e3/Minsk_Prospekt_Nezavisimosti.jpg/1280px-Minsk_Prospekt_Nezavisimosti.jpg",
  },
  {
    id: "4",
    slug: "belorusskaya-kukhnya-top10",
    title: "10 блюд белорусской кухни, которые стоит попробовать",
    excerpt: "Драники, мачанка, холодник и ещё семь причин влюбиться в белорусскую гастрономию. С адресами лучших ресторанов.",
    content: SHARED_CONTENT,
    category: "food",
    tags: ["еда", "кухня", "рестораны", "драники"],
    author: { name: "Ирина Соколова", avatar: "", role: "Гастрономический редактор" },
    publishedAt: "2026-03-30",
    readingTime: 6,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5e/Draniki.jpg/1280px-Draniki.jpg",
  },
  {
    id: "5",
    slug: "brest-krepost-istoriya",
    title: "Брестская крепость: история, которую нельзя забыть",
    excerpt: "Мемориальный комплекс, который производит неизгладимое впечатление. Как подготовиться к визиту и что обязательно увидеть.",
    content: SHARED_CONTENT,
    category: "history",
    tags: ["Брест", "история", "мемориал", "Вторая мировая"],
    author: { name: "Максим Ковалёв", avatar: "", role: "Редактор" },
    publishedAt: "2026-03-20",
    readingTime: 8,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8e/Brest_Fortress_-_Kholm_Gate.jpg/1280px-Brest_Fortress_-_Kholm_Gate.jpg",
  },
  {
    id: "6",
    slug: "sovetyi-dlya-puteshestvennikov",
    title: "7 советов для путешествия по Беларуси самостоятельно",
    excerpt: "Транспорт, жильё, связь, деньги и местные особенности — всё, что поможет сделать поездку комфортной и без сюрпризов.",
    content: SHARED_CONTENT,
    category: "tips",
    tags: ["советы", "самостоятельно", "транспорт", "бюджет"],
    author: { name: "AI-гид", avatar: "", role: "AI-гид Vandrouka" },
    publishedAt: "2026-03-12",
    readingTime: 4,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f8/Grodno_Old_Town.jpg/1280px-Grodno_Old_Town.jpg",
  },
  {
    id: "7",
    slug: "grodno-arkhitektura",
    title: "Гродно: самый европейский город Беларуси",
    excerpt: "Барочные костёлы, узкие улочки и атмосфера Центральной Европы. Почему Гродно стоит отдельной поездки.",
    content: SHARED_CONTENT,
    category: "culture",
    tags: ["Гродно", "архитектура", "культура", "барокко"],
    author: { name: "Ирина Соколова", avatar: "", role: "Гастрономический редактор" },
    publishedAt: "2026-03-05",
    readingTime: 6,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a3/Grodno_Farny_Church.jpg/1280px-Grodno_Farny_Church.jpg",
  },
  {
    id: "8",
    slug: "augustovskiy-kanal",
    title: "Августовский канал: водный маршрут на байдарках",
    excerpt: "200 лет истории и 100 километров живописных шлюзов. Как организовать сплав по одному из красивейших каналов Европы.",
    content: SHARED_CONTENT,
    category: "nature",
    tags: ["природа", "байдарки", "канал", "активный отдых"],
    author: { name: "Максим Ковалёв", avatar: "", role: "Редактор" },
    publishedAt: "2026-02-25",
    readingTime: 7,
    coverImage: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/Augustow_Canal_Belarus.jpg/1280px-Augustow_Canal_Belarus.jpg",
  },
];
