"use client";

import Link from "next/link";
import { MapPin, Sparkles, Users, Shield, Zap, Globe } from "lucide-react";
import styles from "./PublicPage.module.scss";

export function AboutContent() {
  const features = [
    {
      icon: <Sparkles size={20} />,
      title: "AI-гид",
      text: "Персональный помощник на базе языковой модели. Составляет маршруты, отвечает на вопросы и адаптируется под ваши интересы.",
    },
    {
      icon: <MapPin size={20} />,
      title: "Интерактивная карта",
      text: "Маршруты отображаются на карте в реальном времени. Точки, расстояния, время в пути — всё в одном месте.",
    },
    {
      icon: <Users size={20} />,
      title: "Групповое планирование",
      text: "Организатор создаёт группу, приглашает участников. Каждый выбирает интересные места, AI строит общий маршрут.",
    },
    {
      icon: <Shield size={20} />,
      title: "Сопровождение",
      text: "Онлайн-куратор берёт на себя бронирование билетов, отелей, трансфера и экскурсий.",
    },
    {
      icon: <Zap size={20} />,
      title: "Быстрый старт",
      text: "Бесплатный план без регистрации карты. Маршрут с 5 точками, карта, PDF-экспорт — сразу.",
    },
    {
      icon: <Globe size={20} />,
      title: "Только Беларусь",
      text: "Мы специализируемся на одной стране. База достопримечательностей, актуальные цены, местные советы.",
    },
  ];

  const team = [
    { name: "TIC Belarus", role: "Tourist Information Centre for Belarus", desc: "Государственная организация по развитию туризма в Беларуси." },
    { name: "AI-гид", role: "AI-гид", desc: "Виртуальный помощник, обученный на данных о туристических маршрутах Беларуси." },
  ];

  return (
    <div className={styles.pageFull}>
      {/* Hero */}
      <div className={styles.hero}>
        <div className={styles.heroLabel}>
          <Globe size={13} /> О платформе
        </div>
        <h1 className={styles.heroTitle}>
          Vandrouka — конструктор маршрутов по Беларуси
        </h1>
        <p className={styles.heroSubtitle}>
          Мы создали платформу, которая делает планирование путешествий по Беларуси простым и приятным.
          AI-гид, интерактивная карта, расчёт бюджета и групповое планирование — всё в одном месте.
        </p>
      </div>

      {/* Mission */}
      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Наша миссия</h2>
          <p className={styles.sectionText}>
            Беларусь — страна с богатой историей, уникальной природой и гостеприимными людьми.
            Но туристическая инфраструктура часто не успевает за интересом путешественников.
            Vandrouka закрывает этот разрыв: мы помогаем людям открывать Беларусь — самостоятельно,
            в группе или с куратором.
          </p>
          <p className={styles.sectionText}>
            Платформа разработана совместно с Tourist Information Centre for Belarus (TIC Belarus) —
            организацией, которая уже много лет занимается развитием туризма в стране.
          </p>
        </div>
      </div>

      {/* Features grid */}
      <div className={styles.cardsGrid}>
        {features.map((f) => (
          <div key={f.title} className={styles.card}>
            <div className={styles.cardIcon}>{f.icon}</div>
            <h3 className={styles.cardTitle}>{f.title}</h3>
            <p className={styles.cardText}>{f.text}</p>
          </div>
        ))}
      </div>

      {/* Tech */}
      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Технологии</h2>
          <p className={styles.sectionText}>
            Vandrouka построена на современном стеке: Next.js 15, React 19, TypeScript.
            AI-функции работают через API языковых моделей. Карты — OpenStreetMap через Leaflet.
            Данные хранятся локально в браузере — мы не собираем личную информацию без вашего согласия.
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Команда</h2>
          {team.map((m) => (
            <div key={m.name} className={styles.section}>
              <h3 className={styles.cardTitle}>{m.name} — {m.role}</h3>
              <p className={styles.sectionText}>{m.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className={styles.cta}>
        <h2 className={styles.ctaTitle}>Готовы спланировать поездку?</h2>
        <p className={styles.ctaText}>
          Начните бесплатно — создайте маршрут за несколько минут с помощью AI-гида.
        </p>
        <Link href="/auth" className={styles.ctaBtn}>
          <Sparkles size={16} /> Начать бесплатно
        </Link>
      </div>
    </div>
  );
}
