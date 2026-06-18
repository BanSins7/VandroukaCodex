"use client";

import { useEffect, useState } from "react";
import { HelpCircle, ChevronDown } from "lucide-react";
import styles from "./PublicPage.module.scss";

interface FaqItem {
  id?: string;
  category: string;
  q: string;
  a: string;
}

const STATIC_FAQ: FaqItem[] = [
  { category: "Общее", q: "Что такое Vandrouka?", a: "Vandrouka — AI-платформа для планирования путешествий по Беларуси. AI-гид помогает составить маршрут, рассчитать бюджет и организовать групповую поездку." },
  { category: "Общее", q: "Для кого создана платформа?", a: "Для туристов, планирующих поездку по Беларуси: одиночных путешественников, групп друзей, семей с детьми и иностранных гостей." },
  { category: "Общее", q: "Поддерживаются ли языки кроме русского?", a: "Да, интерфейс доступен на русском, английском, белорусском и китайском языках. Выбор языка — в правом верхнем углу." },
  { category: "Аккаунт", q: "Нужна ли регистрация для использования?", a: "Нет. Гостевой режим позволяет создать маршрут с 5 точками и открыть карту без регистрации. Для групповых функций и сохранения истории нужен аккаунт." },
  { category: "Аккаунт", q: "Как войти через Google или Telegram?", a: "На странице авторизации нажмите кнопку «Войти через Google» или «Войти через Telegram». Учётная запись создаётся автоматически." },
  { category: "Аккаунт", q: "Можно ли удалить аккаунт?", a: "Да. Перейдите в «Настройки → Аккаунт» и выберите «Удалить аккаунт». Все данные будут удалены в течение 30 дней." },
  { category: "Маршруты", q: "Как AI составляет маршрут?", a: "Просто напишите AI-гиду, куда хотите поехать и сколько дней у вас есть. AI предложит точки, порядок посещения, примерный бюджет и время на каждый объект." },
  { category: "Маршруты", q: "Можно ли добавить свои точки в маршрут?", a: "Да. В планировщике выберите любые достопримечательности из каталога и добавьте их в маршрут. AI автоматически оптимизирует порядок." },
  { category: "Маршруты", q: "Как экспортировать маршрут?", a: "Кнопка «Экспорт» рядом с маршрутом позволяет скачать PDF с картой и деталями или Excel-таблицу с бюджетом." },
  { category: "Группы", q: "Сколько человек может быть в группе?", a: "До 8 участников в одной поездке. Организатор приглашает участников по email или ссылке." },
  { category: "Группы", q: "Как работает групповой чат?", a: "Все участники поездки видят общий чат в реальном времени. Можно отправлять сообщения, голосовать за активности, делиться геолокацией и создавать задачи." },
  { category: "Оплата", q: "Как работает бесплатный тариф?", a: "Тариф Free даёт доступ к AI-гиду, маршруту с 5 точками, карте и PDF-экспорту. Подходит для первого знакомства с платформой." },
  { category: "Оплата", q: "Как оплатить подписку?", a: "Через bePaid — белорусский платёжный шлюз. Принимаются карты Visa, Mastercard, Maestro. Данные карты не хранятся на наших серверах." },
  { category: "Оплата", q: "Есть ли пробный период для платных тарифов?", a: "Да, 7-дневный пробный период для тарифа Paid после первой регистрации. Введение данных карты не требуется." },
];

export function FaqContent() {
  const [items, setItems] = useState<FaqItem[]>(STATIC_FAQ);
  const [open, setOpen] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>("Все");

  useEffect(() => {
    fetch("/api/faq")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.items) && data.items.length > 0) {
          setItems(data.items.map((d: any) => ({ id: d.id, category: d.category, q: d.question, a: d.answer })));
        }
      })
      .catch(() => {});
  }, []);

  const categories = [...new Set(items.map((i) => i.category))];

  const filtered =
    activeCategory === "Все"
      ? items
      : items.filter((i) => i.category === activeCategory);

  const toggle = (q: string) => setOpen(open === q ? null : q);

  return (
    <div className={styles.pageFull}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>
          <HelpCircle size={13} /> FAQ
        </div>
        <h1 className={styles.heroTitle}>Часто задаваемые вопросы</h1>
        <p className={styles.heroSubtitle}>
          Ответы на самые популярные вопросы о Vandrouka, тарифах и функциях платформы.
        </p>
      </div>

      <div className={styles.faqCategoryNav}>
        {["Все", ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            className={`${styles.faqCategoryBtn} ${activeCategory === cat ? styles.faqCategoryBtnActive : ""}`}
            onClick={() => setActiveCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className={styles.faqAccordion}>
        {filtered.map((item) => {
          const isOpen = open === item.q;
          return (
            <div key={item.q} className={`${styles.faqAccordionItem} ${isOpen ? styles.faqAccordionItemOpen : ""}`}>
              <button
                type="button"
                className={styles.faqAccordionTrigger}
                onClick={() => toggle(item.q)}
                aria-expanded={isOpen}
              >
                <span className={styles.faqAccordionQ}>{item.q}</span>
                <ChevronDown
                  size={16}
                  className={`${styles.faqChevron} ${isOpen ? styles.faqChevronOpen : ""}`}
                  aria-hidden="true"
                />
              </button>
              {isOpen && (
                <div className={styles.faqAccordionBody}>
                  <p className={styles.faqAccordionA}>{item.a}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
