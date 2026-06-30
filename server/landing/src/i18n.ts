import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const resources = {
  en: {
    translation: {
      header: {
        brand: "Vandrouka",
        login: "Log in",
        register: "Sign up"
      },
      hero: {
        discover: "DISCOVERING THE WORLD",
        inspire: "WE INSPIRE FOR",
        hundreds: "hundreds",
        new: "NEW",
        discoveries: "DISCOVERIES",
        plan: "Plan your trip"
      },
      section2: {
        title1: "DISCOVER THE BEAUTY OF BELARUS",
        title2: "PLACES WHERE HISTORY COMES ALIVE"
      },
      section3: {
        title1: "VANDROUKA — YOUR DIGITAL GUIDE",
        title2: "AND ASSISTANT IN TRAVELS",
        features: [
          {
            title: "PERSONAL ASSISTANT",
            description: "Our smart assistant will answer any of your questions during the trip, becoming a reliable companion at every point of the route."
          },
          {
            title: "IDEAL ROUTES",
            description: "We will automatically build the perfect path, carefully taking into account the tastes, rhythm, and preferences of each member of your team."
          },
          {
            title: "TICKETS AND BUDGET",
            description: "All purchased tickets, necessary documents, and a detailed summary of probable costs are always at your fingertips."
          },
          {
            title: "BOOKINGS AND GUIDES",
            description: "Find a professional guide and book the best hotels, baths, and other leisure places you dream of visiting."
          }
        ]
      },
      events: {
        title: "EVENTS",
        viewAll: "VIEW ALL"
      },
      journal: {
        title: "JOURNAL",
        readAll: "READ ALL"
      },
      footer: {
        privacy: "Privacy Policy",
        terms: "Terms of Use",
        contacts: "CONTACTS"
      }
    }
  },
  zh: {
    translation: {
      header: {
        brand: "Vandrouka",
        login: "登入",
        register: "註冊"
      },
      hero: {
        discover: "探索世界",
        inspire: "我們激發",
        hundreds: "數百個",
        new: "新的",
        discoveries: "發現",
        plan: "計畫您的旅行"
      },
      section2: {
        title1: "探索白俄羅斯之美",
        title2: "歷史重現的地方"
      },
      section3: {
        title1: "VANDROUKA — 您的數字導遊",
        title2: "和旅行助手",
        features: [
          {
            title: "私人助手",
            description: "我們的智能助手將在旅途中回答您的任何問題，成為每個行程點的可靠伴侶。"
          },
          {
            title: "完美路線",
            description: "我們將自動構建完美的路線，仔細考慮您團隊每個成員的口味、節奏和偏好。"
          },
          {
            title: "門票與預算",
            description: "所有購買的門票、必要的文件以及可能的費用的詳細摘要都在您的指尖。"
          },
          {
            title: "預訂與導遊",
            description: "尋找專業導遊並預訂您夢想中的最佳酒店、浴場和其他休閒場所。"
          }
        ]
      },
      events: {
        title: "活動",
        viewAll: "查看全部"
      },
      journal: {
        title: "雜誌",
        readAll: "閱讀全部"
      },
      footer: {
        privacy: "隱私政策",
        terms: "使用條款",
        contacts: "聯絡我們"
      }
    }
  },
  ru: {
    translation: {
      header: {
        brand: "Вандроука",
        login: "Войти",
        register: "Зарегистрироваться"
      },
      hero: {
        discover: "ПОЗНАВАЯ МИР",
        inspire: "ВДОХНОВЛЯЕМ НА",
        hundreds: "сотни",
        new: "НОВЫХ",
        discoveries: "ОТКРЫТИЙ",
        plan: "Спланировать свое путешествие"
      },
      section2: {
        title1: "ОТКРОЙТЕ ДЛЯ СЕБЯ КРАСОТУ БЕЛАРУСИ",
        title2: "МЕСТА, ГДЕ ОЖИВАЕТ ИСТОРИЯ"
      },
      section3: {
        title1: "ВАНДРОЎКА — ВАШ ЦИФРОВОЙ ГИД",
        title2: "И ПОМОЩНИК В ПУТЕШЕСТВИЯХ",
        features: [
          {
            title: "ЛИЧНЫЙ ПОМОЩНИК",
            description: "Наш умный ассистент ответит на любые ваши вопросы во время путешествия, став надежным спутником в каждой точке маршрута."
          },
          {
            title: "ИДЕАЛЬНЫЕ МАРШРУТЫ",
            description: "Мы автоматически выстроим идеальный путь, бережно учитывая вкусы, ритм и предпочтения каждого участника вашей команды."
          },
          {
            title: "БИЛЕТЫ И БЮДЖЕТ",
            description: "Все купленные билеты, необходимые документы и детализированная сводка по вероятным затратам всегда у вас под рукой."
          },
          {
            title: "БРОНЬ И ГИДЫ",
            description: "Найдите профессионального гида и забронируйте лучшие отели, бани и другие места отдыха, которые вы мечтаете посетить."
          }
        ]
      },
      events: {
        title: "СОБЫТИЯ",
        viewAll: "Посмотреть все"
      },
      journal: {
        title: "ЖУРНАЛ",
        readAll: "Читать всё"
      },
      footer: {
        privacy: "Политика конфиденциальности",
        terms: "Правила пользования",
        contacts: "КОНТАКТЫ"
      }
    }
  }
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'ru',
    supportedLngs: ['ru', 'en', 'zh'],
    interpolation: {
      escapeValue: false, // react already safes from xss
    },
    detection: {
      order: ['navigator', 'htmlTag', 'path', 'subdomain'],
      caches: ['localStorage']
    }
  });

export default i18n;
