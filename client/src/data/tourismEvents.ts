export interface TourismEvent {
  id: string;
  title: string;
  startDate: string;
  endDate?: string;
  region: string;
  location: string;
  description: string;
  source: string;
}

export const TOURISM_EVENTS_2026: TourismEvent[] = [
  {
    id: "flax-festival-2026",
    title: "Фестиваль льна",
    startDate: "2026-06-27",
    endDate: "2026-06-28",
    region: "Брестская область",
    location: "Пинск",
    description: "Летний фестиваль с региональной культурной и дизайнерской программой.",
    source: "https://www.belarus.by/en/about-belarus/belarus-events",
  },
  {
    id: "independence-day-2026",
    title: "День Независимости Республики Беларусь",
    startDate: "2026-07-03",
    region: "Вся Беларусь",
    location: "Минск и областные центры",
    description: "Главный государственный праздник; городские программы публикуются ближе к дате.",
    source: "https://president.gov.by/en/gosudarstvo/prazdniki/kalendar-2026",
  },
  {
    id: "kupalle-2026",
    title: "Купальские праздники",
    startDate: "2026-07-06",
    endDate: "2026-07-07",
    region: "Вся Беларусь",
    location: "Региональные площадки",
    description: "Традиционные праздники Купалья; точную программу нужно проверять у местных организаторов.",
    source: "https://president.gov.by/en/gosudarstvo/prazdniki",
  },
  {
    id: "slavianski-bazaar-2026",
    title: "Славянский базар в Витебске",
    startDate: "2026-07-14",
    endDate: "2026-07-20",
    region: "Витебская область",
    location: "Витебск",
    description: "Юбилейный международный фестиваль искусств; основная программа проходит 16-19 июля.",
    source: "https://fest-sbv.by/",
  },
  {
    id: "peoples-unity-day-2026",
    title: "День народного единства",
    startDate: "2026-09-17",
    region: "Вся Беларусь",
    location: "Минск и регионы",
    description: "Государственный праздник с региональными культурными программами.",
    source: "https://president.gov.by/en/gosudarstvo/prazdniki",
  },
];
