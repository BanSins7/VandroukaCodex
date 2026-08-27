"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@payloadcms/ui";

const resources: Record<string, { title: string; description: string }> = {
  users: { title: "Пользователи", description: "Живые аккаунты без паролей, токенов и закрытых security-полей." },
  trips: { title: "Поездки", description: "Основные данные поездки и полная карточка маршрута, бюджета, календаря, задач и участников." },
  messages: { title: "Сообщения", description: "Личные данные. Доступ только администраторам и модераторам; удаление мягкое." },
  members: { title: "Участники поездок", description: "Роли и статусы участников поездок." },
  invites: { title: "Приглашения", description: "Приглашения в поездки и их текущий статус." },
  friends: { title: "Друзья", description: "Связи пользователей без приватных профилей." },
  "escort-requests": { title: "Заявки сопровождения", description: "Заявки на сопровождение поездок и их рабочие статусы." },
  "partner-requests": { title: "Заявки партнёров", description: "Заявки на добавление объектов в каталог и мероприятий в календарь." },
  "billing-payments": { title: "Платежи", description: "Журнал платежей: тариф, способ, сумма, статус и связанный пользователь или поездка." },
  "billing-subscriptions": { title: "Подписки", description: "Активные и завершённые подписки пользователей и групп." },
  news: { title: "Новости", description: "Публикации из авторитетной таблицы news_articles." },
  catalog: { title: "Каталог мест", description: "Канонические туристические места Беларуси. Сохранение карточки запускает обновление RAG Алеси." },
  "rag-health": { title: "Состояние RAG", description: "Количество индексных фрагментов; embeddings и исходный текст скрыты." },
  audit: { title: "Журнал действий", description: "Доступен только суперадминистратору." },
};

const resourceRoles: Record<string, string[]> = {
  users: ["superadmin", "admin"], trips: ["superadmin", "admin"],
  messages: ["superadmin", "admin", "moderator"], members: ["superadmin", "admin"],
  invites: ["superadmin", "admin"], friends: ["superadmin", "admin"],
  "escort-requests": ["superadmin", "admin"], "partner-requests": ["superadmin", "admin", "content-manager"],
  "billing-payments": ["superadmin", "admin"], "billing-subscriptions": ["superadmin", "admin"],
  news: ["superadmin", "admin", "content-manager"], catalog: ["superadmin", "admin", "content-manager"],
  "rag-health": ["superadmin", "admin"], audit: ["superadmin"],
};

const columnLabels: Record<string, string> = {
  id: "ID", email: "Email", name: "Имя", title: "Название", is_verified: "Email подтверждён",
  profile_complete: "Профиль заполнен", onboarding_step: "Шаг онбординга", created_at: "Создано",
  updated_at: "Обновлено", deleted_at: "Удалено", owner_email: "Владелец", start_date: "Начало",
  end_date: "Окончание", total_budget: "Бюджет", currency: "Валюта", workspace_mode: "Тип поездки",
  members: "Участники", route_stops: "Точки маршрута", tasks: "Задачи", type: "Тип",
  category: "Категория", status: "Статус", amount: "Сумма", trip: "Поездка", paid_by: "Оплатил",
  author: "Автор", author_email: "Email автора", text: "Текст", is_deleted: "Скрыто", edited_at: "Изменено",
  trip_id: "ID поездки", user_id: "ID пользователя", role: "Роль", location: "Локация", joined_at: "Вступил",
  sent_at: "Отправлено", user_email: "Пользователь", friend_id: "ID друга", friend_email: "Друг",
  note: "Заметка", shared_count: "Общих поездок", subtype: "Подтип", comment: "Комментарий",
  requester_email: "Пользователь", request_type: "Тип заявки", object_name: "Объект", object_category: "Категория объекта", address: "Адрес",
  event_name: "Мероприятие", event_datetime: "Дата и время", venue: "Место проведения", event_category: "Категория мероприятия",
  participation_cost: "Стоимость участия", contact_name: "Контактное лицо", phone: "Телефон", official_url: "Официальная ссылка",
  photo_url: "Фото", tag: "Тег", summary: "Описание", image: "Изображение", published_at: "Опубликовано",
  is_published: "Показывается", position: "Порядок", name_en: "Название EN", city: "Город",
  region: "Область", rating: "Рейтинг", price: "Цена", entry_fee: "Вход, BYN", duration: "Длительность",
  working_hours: "Режим работы", lat: "Широта", lng: "Долгота", is_active: "Активно", has_photo: "Фото",
  photo_candidates: "Кандидаты фото", source: "Источник", source_reference: "Источник / примечание", source_url: "URL источника",
  chunks: "Фрагменты", last_updated: "Последнее обновление", admin_email: "Администратор",
  admin_role: "Роль администратора", action: "Действие", resource: "Раздел", resource_id: "ID записи",
  description: "Описание", settings_json: "Настройки", owner_id: "ID владельца", owner_name: "Имя владельца",
  stops: "Точки", legs: "Переезды", categories: "Категории", limit_amount: "Лимит", spent_amount: "Потрачено",
  calendar: "Календарь", locations: "Места", invites: "Приглашения", target_kind: "Назначение", plan_tier: "Тариф",
  billing_period: "Период", payment_method: "Способ оплаты", provider: "Провайдер", paid_at: "Оплачено",
  refunded_at: "Возвращено", subject_kind: "Тип подписки", tier: "Тариф", current_period_start: "Начало периода",
  current_period_end: "Окончание периода", auto_renew: "Автопродление", source_payment_id: "Платёж-основание",
  cancelled_at: "Отменено", unesco_status: "ЮНЕСКО", content_status: "Публикация", rag_status: "RAG",
  alesya_enabled: "Алеся",
};

const sectionLabels: Record<string, string> = {
  trip: "Поездка", members: "Участники", route: "Маршрут", budget: "Бюджет",
  calendar: "Календарь", tasks: "Задачи", invites: "Приглашения", locations: "Места",
};

const preferredColumns: Record<string, string[]> = {
  users: ["email", "name", "is_verified", "profile_complete", "onboarding_step", "created_at"],
  trips: ["name", "owner_email", "start_date", "end_date", "members", "route_stops", "total_budget", "currency", "workspace_mode"],
  messages: ["trip", "author", "author_email", "text", "type", "is_deleted", "created_at"],
  members: ["trip", "email", "name", "role", "status", "location", "joined_at"],
  invites: ["trip", "email", "status", "sent_at"],
  friends: ["user_email", "friend_email", "note", "shared_count", "created_at"],
  "escort-requests": ["id", "trip", "requester_email", "subtype", "status", "comment", "created_at"],
  "partner-requests": ["request_type", "object_name", "event_name", "contact_name", "email", "status", "created_at"],
  "billing-payments": ["id", "user_email", "trip", "plan_tier", "amount", "currency", "status", "paid_at", "created_at"],
  "billing-subscriptions": ["id", "user_email", "trip", "tier", "status", "current_period_end", "auto_renew", "created_at"],
  news: ["title", "tag", "is_published", "position", "published_at"],
  catalog: ["name", "category", "city", "region", "unesco_status", "content_status", "is_active", "has_photo", "photo_candidates", "rag_status"],
  "rag-health": ["source", "chunks", "last_updated"],
  audit: ["admin_email", "admin_role", "action", "resource", "resource_id", "created_at"],
};

type Row = Record<string, unknown>;
type CatalogFilterOptions = {
  cities: string[];
  regions: string[];
  categories: string[];
  unescoStatuses: string[];
  contentStatuses: string[];
  ragStatuses: string[];
};
type CatalogFilters = {
  category: string;
  city: string;
  region: string;
  unesco: string;
  contentStatus: string;
  active: string;
  photo: string;
  candidates: string;
  rag: string;
};
type Result = { rows: Row[]; total: number; page: number; limit: number; filterOptions?: CatalogFilterOptions };
type FieldOption = { label: string; value: string };
type EditorField = {
  key: string;
  label: string;
  section: string;
  type?: "text" | "number" | "date" | "select" | "toggle" | "textarea" | "multiselect";
  options?: FieldOption[];
  description?: string;
  placeholder?: string;
  wide?: boolean;
  min?: number;
  max?: number;
  step?: number;
  hideOnCreate?: boolean;
};
type EditorSection = { key: string; title: string; description?: string };

type PhotoCandidate = {
  id: number;
  provider: "wikimedia" | "openverse" | "pexels" | "unsplash";
  title: string | null;
  sourcePageUrl: string;
  imageUrl: string;
  previewUrl: string | null;
  author: string | null;
  authorUrl: string | null;
  licenseCode: string | null;
  licenseUrl: string | null;
  attribution: string | null;
  width: number | null;
  height: number | null;
  score: number;
  rightsVerified: boolean;
  status: "candidate" | "approved" | "rejected";
  verifiedAt: string | null;
  metadata?: Record<string, unknown>;
};

const THEME_OPTIONS: FieldOption[] = [
  ["Достопримечательности", "sightseeing"], ["ЮНЕСКО — Всемирное наследие", "unesco-world-heritage"],
  ["ЮНЕСКО — Предварительный список", "unesco-tentative"], ["ЮНЕСКО — Нематериальное наследие", "unesco-intangible"],
  ["Экотуризм", "eco-tourism"], ["Религиозный туризм", "religious-tourism"], ["Этнотуризм", "ethno-tourism"],
  ["Военная история", "military-history"], ["Гастрономия", "gastronomic-tourism"], ["Активный туризм", "active-tourism"],
  ["Агротуризм", "agritourism"], ["Событийный туризм", "event-tourism"], ["Образовательный туризм", "educational-tourism"],
  ["Деловой туризм", "business-tourism"], ["Промышленный туризм", "industrial-tourism"], ["Охотничий туризм", "hunting-tourism"],
  ["Национальный парк", "national-park"], ["Заповедник", "nature-reserve"], ["Заказник", "zakaznik"],
  ["Рамсарская территория", "ramsar"], ["Биосферный резерват", "biosphere"],
].map(([label, value]) => ({ label, value }));

const PROTECTED_OPTIONS: FieldOption[] = [
  { label: "Национальный парк", value: "national-park" },
  { label: "Заповедник", value: "nature-reserve" },
  { label: "Заказник", value: "zakaznik" },
  { label: "Рамсарская территория", value: "ramsar" },
  { label: "Биосферный резерват", value: "biosphere" },
];

const editorSections: Record<string, EditorSection[]> = {
  users: [
    { key: "profile", title: "Профиль" },
    { key: "state", title: "Состояние аккаунта", description: "Системные флаги меняйте только когда понимаете последствия для входа и онбординга." },
  ],
  trips: [
    { key: "main", title: "Основное" },
    { key: "dates", title: "Даты поездки" },
    { key: "budget", title: "Бюджет" },
  ],
  news: [
    { key: "content", title: "Материал" },
    { key: "visual", title: "Изображение" },
    { key: "publication", title: "Публикация" },
  ],
  catalog: [
    { key: "main", title: "Основная информация", description: "Название и описание должны однозначно описывать реальный объект." },
    { key: "taxonomy", title: "Тематики и Алеся", description: "Выберите все подходящие коллекции. Эти признаки используются в фильтрах каталога и RAG Алеси." },
    { key: "location", title: "Местоположение", description: "Координаты обязательны для полноценной карточки, карты и ответов Алеси." },
    { key: "visit", title: "Посещение" },
    { key: "source", title: "Источник данных", description: "Источник хранится внутри CMS и нужен для проверки фактов; публично технический provenance не показывается." },
    { key: "publication", title: "Публикация", description: "Новая карточка сначала сохраняется как черновик. После проверки данных и фото её можно опубликовать." },
  ],
};

const editorFields: Record<string, EditorField[]> = {
  users: [
    { key: "name", label: "Имя", section: "profile", wide: true },
    { key: "onboarding_step", label: "Шаг онбординга", section: "profile", type: "number", min: 0 },
    { key: "is_verified", label: "Email подтверждён", section: "state", type: "toggle", description: "Разрешает обычный вход без повторной верификации email." },
    { key: "profile_complete", label: "Профиль заполнен", section: "state", type: "toggle", description: "Определяет, завершён ли обязательный профиль пользователя." },
  ],
  trips: [
    { key: "name", label: "Название", section: "main", wide: true },
    { key: "workspace_mode", label: "Тип поездки", section: "main", type: "select", options: [
      { label: "Личная", value: "solo" }, { label: "Групповая", value: "group" },
    ] },
    { key: "start_date", label: "Дата начала", section: "dates", type: "date" },
    { key: "end_date", label: "Дата окончания", section: "dates", type: "date" },
    { key: "total_budget", label: "Бюджет", section: "budget", type: "number", min: 0, step: 0.01 },
    { key: "currency", label: "Валюта", section: "budget", type: "select", options: [
      { label: "BYN", value: "BYN" }, { label: "RUB", value: "RUB" },
      { label: "USD", value: "USD" }, { label: "EUR", value: "EUR" },
    ] },
  ],
  news: [
    { key: "tag", label: "Тег", section: "content" },
    { key: "title", label: "Заголовок", section: "content", wide: true },
    { key: "summary", label: "Краткое описание", section: "content", type: "textarea", wide: true },
    { key: "image", label: "URL изображения", section: "visual", wide: true, placeholder: "https://..." },
    { key: "position", label: "Порядок показа", section: "publication", type: "number", min: 0, description: "Чем меньше число, тем выше новость в списке. Обычно менять не нужно." },
    { key: "is_published", label: "Показывать новость", section: "publication", type: "toggle", description: "Включите после финальной проверки текста и изображения." },
  ],
  catalog: [
    { key: "name", label: "Название", section: "main", wide: true },
    { key: "name_en", label: "Название EN", section: "main", wide: true },
    { key: "description", label: "Описание", section: "main", type: "textarea", wide: true },
    { key: "category", label: "Основная категория", section: "main", type: "select", options: [
      { label: "Культура", value: "culture" }, { label: "Еда", value: "food" },
      { label: "Природа", value: "nature" }, { label: "Развлечения", value: "entertainment" },
    ] },

    { key: "theme_tags", label: "Тематические коллекции", section: "taxonomy", type: "multiselect", options: THEME_OPTIONS, wide: true },
    { key: "aliases", label: "Другие названия", section: "taxonomy", wide: true, description: "Через запятую: исторические названия, варианты написания, названия на других языках." },
    { key: "unesco_status", label: "Статус ЮНЕСКО", section: "taxonomy", type: "select", options: [
      { label: "Нет", value: "none" }, { label: "Всемирное наследие", value: "world-heritage" },
      { label: "Предварительный список", value: "tentative" }, { label: "Нематериальное наследие", value: "intangible" },
    ] },
    { key: "protected_area_tags", label: "Охраняемая территория", section: "taxonomy", type: "multiselect", options: PROTECTED_OPTIONS, wide: true },
    { key: "alesya_enabled", label: "Использовать карточку в Алесе", section: "taxonomy", type: "toggle", wide: true, description: "Если включено, после индексации карточка становится каноническим источником RAG Алеси." },

    { key: "city", label: "Город / населённый пункт", section: "location" },
    { key: "region", label: "Область", section: "location" },
    { key: "address", label: "Адрес", section: "location", wide: true, placeholder: "Улица, дом или понятное описание места" },
    { key: "lat", label: "Широта", section: "location", type: "number", min: 51.2, max: 56.3, step: 0.000001 },
    { key: "lng", label: "Долгота", section: "location", type: "number", min: 23.1, max: 32.8, step: 0.000001 },

    { key: "rating", label: "Рейтинг", section: "visit", type: "number", min: 0, max: 10, step: 0.1 },
    { key: "price", label: "Цена (текст)", section: "visit", placeholder: "Например: бесплатно или от 10 BYN" },
    { key: "entry_fee", label: "Вход, BYN", section: "visit", type: "number", min: 0, step: 0.01 },
    { key: "duration", label: "Рекомендуемая длительность", section: "visit", placeholder: "Например: 2–3 часа" },
    { key: "working_hours", label: "Режим работы", section: "visit", type: "textarea", wide: true },

    { key: "source_reference", label: "Источник / примечание", section: "source", wide: true, description: "Например: Belarus.by, официальный сайт учреждения или admin-manual." },
    { key: "source_url", label: "URL источника", section: "source", wide: true, placeholder: "https://..." },

    { key: "content_status", label: "Статус публикации", section: "publication", type: "select", hideOnCreate: true, wide: true, description: "Статус «Опубликовано» автоматически включает карточку на сайте; остальные статусы скрывают её из публичного каталога.", options: [
      { label: "Черновик", value: "draft" }, { label: "На проверке", value: "pending" },
      { label: "Опубликовано", value: "published" }, { label: "Отклонено", value: "rejected" },
      { label: "Архив", value: "archived" },
    ] },
  ],
};

function csvValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  return String(value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
}

function looksLikeCorruptedText(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const text = value.trim();
  return text.length >= 3 && /^\?+(?:\s+\?+)*$/.test(text);
}

function prepareEditingRow(resource: string, row: Row): Row {
  if (resource === "catalog") {
    return {
      ...row,
      theme_tags: csvValues(row.theme_tags),
      aliases: csvValues(row.aliases).join(", "),
      protected_area_tags: csvValues(row.protected_area_tags),
      unesco_status: row.unesco_status || "none",
      source_reference: row.source_reference || "",
      source_url: row.source_url || "",
      working_hours: row.working_hours || "",
      address: row.address || "",
    };
  }
  if (resource !== "users" || !looksLikeCorruptedText(row.name)) return { ...row };
  return { ...row, name: "", _corruptedName: true };
}

function render(value: unknown) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  if (typeof value === "object") return JSON.stringify(value);
  const text = String(value);
  if (looksLikeCorruptedText(text)) return "⚠ Повреждённый текст";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" }).format(date);
  }
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

const categoryLabels: Record<string, string> = { culture: "Культура", food: "Еда", nature: "Природа", entertainment: "Развлечения" };

const EMPTY_CATALOG_FILTERS: CatalogFilters = {
  category: "",
  city: "",
  region: "",
  unesco: "",
  contentStatus: "",
  active: "",
  photo: "",
  candidates: "",
  rag: "",
};

const unescoLabels: Record<string, string> = {
  "world-heritage": "Всемирное наследие",
  tentative: "Предварительный список",
  intangible: "Нематериальное наследие",
  none: "Без статуса ЮНЕСКО",
};

function CatalogFilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: FieldOption[];
  onChange: (value: string) => void;
}) {
  return <label className="vandrouka-catalog-filter">
    <span>{label}</span>
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Все</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>;
}

const statusLabels: Record<string, string> = {
  draft: "Черновик", pending: "На проверке", published: "Опубликовано", approved: "Опубликовано",
  rejected: "Отклонено", archived: "Архив", verified: "Проверено", "needs-review": "Нужно проверить",
  historical: "Архив 2024", new: "Новая", processing: "В работе", done: "Выполнена", closed: "Закрыта",
  active: "Активна", cancelled: "Отменена", paid: "Оплачено", refunded: "Возвращено",
  indexed: "В индексе", error: "Ошибка", solo: "Личная", group: "Групповая",
};

function statusTone(value: string): string {
  if (["published", "approved", "verified", "done", "active", "paid", "indexed"].includes(value)) return "is-success";
  if (["pending", "needs-review", "processing", "new", "draft"].includes(value)) return "is-warning";
  if (["rejected", "error", "cancelled"].includes(value)) return "is-danger";
  if (["archived", "historical", "closed", "refunded"].includes(value)) return "is-muted";
  return "is-neutral";
}

function renderCell(column: string, value: unknown) {
  if (typeof value === "boolean") {
    return <span className={`vandrouka-status-pill ${value ? "is-success" : "is-muted"}`}>{value ? "Да" : "Нет"}</span>;
  }
  const raw = String(value ?? "");
  if (["status", "content_status", "rag_status", "workspace_mode"].includes(column) && raw) {
    return <span className={`vandrouka-status-pill ${statusTone(raw)}`}>{statusLabels[raw] ?? raw}</span>;
  }
  if (column === "unesco_status" && raw) {
    const label = raw === "world-heritage" ? "World Heritage" : raw === "tentative" ? "Tentative" : raw === "intangible" ? "Intangible" : raw;
    return <span className="vandrouka-status-pill is-info">{label}</span>;
  }
  if (column === "category" && raw) {
    const label = categoryLabels[raw] ?? raw;
    return <span className="vandrouka-status-pill is-neutral">{label}</span>;
  }
  return render(value);
}

function localizeDetails(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(localizeDetails);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Row).map(([key, item]) => [
    columnLabels[key] ?? key.replaceAll("_", " "),
    localizeDetails(item),
  ]));
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return render(value);
  return value;
}

function patchBody(resource: string, row: Row, isNew = false) {
  if (resource === "users") return {
    name: row.name,
    isVerified: Boolean(row.is_verified),
    profileComplete: Boolean(row.profile_complete),
    onboardingStep: Number(row.onboarding_step),
  };
  if (resource === "trips") return {
    name: row.name,
    startDate: row.start_date || null,
    endDate: row.end_date || null,
    totalBudget: Number(row.total_budget),
    currency: row.currency,
    workspaceMode: row.workspace_mode,
  };
  if (resource === "news") return {
    tag: row.tag, title: row.title, summary: row.summary, image: row.image,
    position: Number(row.position), isPublished: Boolean(row.is_published),
  };
  if (resource === "catalog") {
    const base = {
      name: row.name,
      nameEn: row.name_en || null,
      description: row.description,
      category: row.category,
      city: row.city || null,
      region: row.region || null,
      address: row.address || null,
      themeTags: csvValues(row.theme_tags),
      aliases: csvValues(row.aliases),
      unescoStatus: row.unesco_status && row.unesco_status !== "none" ? row.unesco_status : null,
      protectedAreaTags: csvValues(row.protected_area_tags),
      alesyaEnabled: Boolean(row.alesya_enabled),
      rating: row.rating === "" || row.rating == null ? 0 : Number(row.rating),
      price: row.price ?? "",
      entryFee: row.entry_fee === "" || row.entry_fee == null ? null : Number(row.entry_fee),
      duration: row.duration ?? "",
      workingHours: row.working_hours ? String(row.working_hours) : null,
      sourceReference: row.source_reference ? String(row.source_reference) : "admin-manual",
      sourceUrl: row.source_url ? String(row.source_url) : null,
      lat: Number(row.lat),
      lng: Number(row.lng),
    };
    if (isNew) return base;
    return {
      ...base,
      contentStatus: row.content_status || "draft",
      isActive: String(row.content_status || "draft") === "published",
    };
  }
  return {};
}

function DetailsPanel({ title, data, onClose }: { title: string; data: unknown; onClose: () => void }) {
  return <div className="vandrouka-drawer-backdrop" onMouseDown={onClose}><aside className="vandrouka-drawer" onMouseDown={(event) => event.stopPropagation()}>
    <header><h2>{title}</h2><button className="vandrouka-button is-secondary" type="button" onClick={onClose}>Закрыть</button></header>
    {data && typeof data === "object" && Object.entries(data as Row).map(([section, value]) => <section key={section}>
      <h3>{sectionLabels[section] ?? columnLabels[section] ?? section.replaceAll("_", " ")}</h3>
      <pre>{JSON.stringify(localizeDetails(value), null, 2)}</pre>
    </section>)}
  </aside></div>;
}

function CatalogCurrentPhoto({ row }: { row: Row }) {
  const image = String(row.image ?? "").trim();
  const approved = Boolean(row.photo_approved);
  const source = String(row.photo_source_url ?? "").trim();
  return <section className="vandrouka-current-photo">
    <div className="vandrouka-editor-section-heading"><h3>Текущая фотография</h3><p>Перед публикацией карточки здесь должна быть подтверждённая фотография с сохранённой лицензией и атрибуцией.</p></div>
    {image ? <div className="vandrouka-current-photo-card">
      <img src={image} alt={String(row.name ?? "Фото объекта")} />
      <div>
        <span className={`vandrouka-status-pill ${approved ? "is-success" : "is-warning"}`}>{approved ? "Права проверены" : "Нужно проверить права"}</span>
        <strong>{String(row.photo_license_code ?? "Лицензия не указана")}</strong>
        <small>{String(row.photo_attribution ?? "Атрибуция не указана")}</small>
        {source && <a href={source} target="_blank" rel="noopener noreferrer">Открыть источник ↗</a>}
      </div>
    </div> : <div className="vandrouka-photo-empty">У карточки пока нет фотографии. Используйте подбор ниже и подтвердите подходящий вариант.</div>}
  </section>;
}

function CatalogPhotoCandidatesPanel({ catalogId, onChanged }: { catalogId: string; onChanged: (message: string) => void }) {
  const [items, setItems] = useState<PhotoCandidate[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/admin/content/catalog/${encodeURIComponent(catalogId)}/photo-candidates`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось загрузить кандидатов фото");
      setItems(Array.isArray(payload.items) ? payload.items : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось загрузить кандидатов фото");
    }
  }, [catalogId]);

  useEffect(() => { void load(); }, [load]);

  async function search() {
    setBusy("search"); setError(""); setWarnings([]);
    try {
      const response = await fetch(`/api/admin/content/catalog/${encodeURIComponent(catalogId)}/photo-candidates`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perProvider: 8 }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Поиск фотографий не выполнен");
      setItems(Array.isArray(payload.candidates) ? payload.candidates : []);
      setWarnings(Array.isArray(payload.warnings) ? payload.warnings : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Поиск фотографий не выполнен");
    } finally { setBusy(""); }
  }

  async function candidateAction(candidate: PhotoCandidate, action: "approve" | "reject" | "reset") {
    setBusy(`${candidate.id}:${action}`); setError("");
    try {
      const confirmRights = action === "approve" && candidate.provider === "openverse" && !candidate.rightsVerified;
      const response = await fetch(`/api/admin/content/catalog/${encodeURIComponent(catalogId)}/photo-candidates/${candidate.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, confirmRights }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось изменить фотографию");
      setItems(Array.isArray(payload.items) ? payload.items : []);
      if (action === "approve") onChanged("Фотография сохранена в BELTRIP. Предыдущую версию можно откатить.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось изменить фотографию");
    } finally { setBusy(""); }
  }

  async function rollbackPhoto() {
    setBusy("rollback"); setError("");
    try {
      const response = await fetch(`/api/admin/content/catalog/${encodeURIComponent(catalogId)}/photo-rollback`, { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Предыдущей фотографии нет");
      onChanged("Предыдущая фотография восстановлена.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Откат фотографии не выполнен");
    } finally { setBusy(""); }
  }

  return <section className="vandrouka-photo-manager">
    <div className="vandrouka-photo-manager-heading">
      <div><h3>Фотографии объекта</h3><p>Поиск ничего не публикует автоматически. Сначала убедитесь, что на фото именно этот объект, затем проверьте источник и лицензию.</p></div>
      <div>
        <button className="vandrouka-button is-primary" type="button" disabled={Boolean(busy)} onClick={search}>{busy === "search" ? "Ищем…" : "Найти фото"}</button>
        <button className="vandrouka-button is-secondary" type="button" disabled={Boolean(busy)} onClick={rollbackPhoto}>Откатить фото</button>
      </div>
    </div>
    {warnings.length > 0 && <div className="vandrouka-photo-warning">Не все источники ответили: {warnings.join(" · ")}</div>}
    {error && <div className="vandrouka-admin-error">{error}</div>}
    {items.length === 0 && <p className="vandrouka-photo-empty">Кандидатов пока нет. Нажмите «Найти фото». Wikimedia Commons и Openverse работают без API-ключей.</p>}
    <div className="vandrouka-photo-grid">{items.map((candidate) => {
      const blockReason = String(candidate.metadata?.approvalBlockedReason ?? "");
      const canApprove = candidate.provider !== "unsplash" && Boolean(candidate.licenseCode && candidate.attribution);
      const approvalLabel = candidate.provider === "openverse" && !candidate.rightsVerified ? "Права проверены — использовать" : "Использовать";
      return <article key={candidate.id} className={`vandrouka-photo-card is-${candidate.status}`}>
        {candidate.previewUrl && <img src={candidate.previewUrl} alt={candidate.title || "Кандидат фотографии"} loading="lazy" />}
        <div className="vandrouka-photo-card-body">
          <div className="vandrouka-photo-card-topline"><strong>{candidate.provider}</strong><span className={`vandrouka-status-pill ${candidate.status === "approved" ? "is-success" : candidate.status === "rejected" ? "is-danger" : "is-warning"}`}>{candidate.status === "approved" ? "Используется" : candidate.status === "rejected" ? "Отклонено" : "Кандидат"}</span></div>
          <span>{candidate.title || "Без названия"}</span>
          <small>{candidate.author || "Автор не указан"}{candidate.width && candidate.height ? ` · ${candidate.width}×${candidate.height}` : ""}</small>
          <small>{candidate.licenseCode || "Лицензия требует ручной проверки"}</small>
          <div className="vandrouka-photo-links"><a href={candidate.sourcePageUrl} target="_blank" rel="noopener noreferrer">Источник ↗</a>{candidate.licenseUrl && <a href={candidate.licenseUrl} target="_blank" rel="noopener noreferrer">Лицензия ↗</a>}</div>
          {blockReason && <p>{blockReason}</p>}
          <div className="vandrouka-photo-actions">
            {candidate.status !== "approved" && <button className="vandrouka-button is-success" type="button" disabled={!canApprove || Boolean(busy)} onClick={() => candidateAction(candidate, "approve")}>{approvalLabel}</button>}
            {candidate.status === "rejected"
              ? <button className="vandrouka-button is-secondary" type="button" disabled={Boolean(busy)} onClick={() => candidateAction(candidate, "reset")}>Вернуть</button>
              : candidate.status !== "approved" && <button className="vandrouka-button is-danger-ghost" type="button" disabled={Boolean(busy)} onClick={() => candidateAction(candidate, "reject")}>Отклонить</button>}
          </div>
        </div>
      </article>;
    })}</div>
  </section>;
}

function EditorFieldControl({ field, editing, setEditing }: { field: EditorField; editing: Row; setEditing: (row: Row) => void }) {
  const value = editing[field.key];
  if (field.type === "toggle") {
    const checked = Boolean(value);
    return <div className={`vandrouka-editor-field vandrouka-switch-field ${field.wide ? "is-wide" : ""}`}>
      <div><strong>{field.label}</strong>{field.description && <small>{field.description}</small>}</div>
      <button
        type="button"
        className={`vandrouka-switch-control ${checked ? "is-on" : ""}`}
        role="switch"
        aria-checked={checked}
        onClick={() => setEditing({ ...editing, [field.key]: !checked })}
      ><span aria-hidden="true" /><b>{checked ? "Да" : "Нет"}</b></button>
    </div>;
  }

  if (field.type === "multiselect") {
    const selected = new Set(csvValues(value));
    return <div className={`vandrouka-editor-field vandrouka-multiselect-field ${field.wide ? "is-wide" : ""}`}>
      <span className="vandrouka-field-label">{field.label}</span>
      {field.description && <small>{field.description}</small>}
      <div className="vandrouka-choice-grid">{field.options?.map((option) => {
        const active = selected.has(option.value);
        return <button
          key={option.value}
          type="button"
          className={active ? "is-selected" : ""}
          aria-pressed={active}
          onClick={() => {
            const next = new Set(selected);
            if (active) next.delete(option.value); else next.add(option.value);
            setEditing({ ...editing, [field.key]: Array.from(next) });
          }}
        >{option.label}</button>;
      })}</div>
    </div>;
  }

  const common = {
    value: String(value ?? ""),
    onChange: (next: string) => setEditing({ ...editing, [field.key]: next }),
  };
  return <label className={`vandrouka-editor-field ${field.wide ? "is-wide" : ""}`}>
    <span className="vandrouka-field-label">{field.label}</span>
    {field.description && <small>{field.description}</small>}
    {field.type === "select"
      ? <select value={common.value} onChange={(event) => common.onChange(event.target.value)}><option value="" disabled>Выберите значение</option>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
      : field.type === "textarea"
        ? <textarea rows={4} value={common.value} placeholder={field.placeholder} onChange={(event) => common.onChange(event.target.value)} />
        : <input
          type={field.type ?? "text"}
          min={field.min}
          max={field.max}
          step={field.step ?? (field.type === "number" ? "any" : undefined)}
          value={common.value}
          placeholder={field.placeholder}
          onChange={(event) => common.onChange(event.target.value)}
        />}
  </label>;
}

export default function ResourceBrowser() {
  const { user } = useAuth();
  const role = String((user as { role?: string } | null)?.role ?? "");
  const params = useSearchParams();
  const candidate = params.get("resource") ?? "users";
  const resource = resources[candidate] ? candidate : "users";
  const meta = resources[resource];
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilters>({ ...EMPTY_CATALOG_FILTERS });
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRagId, setPendingRagId] = useState("");
  const [busy, setBusy] = useState("");
  const [details, setDetails] = useState<{ title: string; data: unknown } | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);

  useEffect(() => {
    setPage(1);
    setSubmitted("");
    setQuery("");
    setCatalogFilters({ ...EMPTY_CATALOG_FILTERS });
    setResult(null);
    setEditing(null);
  }, [resource]);

  const requestQuery = useMemo(() => {
    const search = new URLSearchParams({ page: String(page), limit: "50", q: submitted });
    if (resource === "catalog") {
      Object.entries(catalogFilters).forEach(([key, value]) => {
        if (value) search.set(key, value);
      });
    }
    return search.toString();
  }, [resource, page, submitted, catalogFilters]);

  const exportHref = useMemo(() => {
    const search = new URLSearchParams({ format: "csv", limit: "5000", q: submitted });
    if (resource === "catalog") {
      Object.entries(catalogFilters).forEach(([key, value]) => {
        if (value) search.set(key, value);
      });
    }
    return `/api/admin/resources/${resource}?${search.toString()}`;
  }, [resource, submitted, catalogFilters]);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`/api/admin/resources/${resource}?${requestQuery}`, { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error((await response.json()).error ?? "Ошибка загрузки"); return response.json(); })
      .then(setResult).catch((caught) => { if (caught.name !== "AbortError") setError(caught.message); });
    return () => controller.abort();
  }, [resource, requestQuery, reload]);

  const columns = useMemo(() => {
    if (!result?.rows[0]) return [];
    const available = new Set(Object.keys(result.rows[0]));
    const preferred = preferredColumns[resource] ?? [];
    const selected = preferred.filter((key) => available.has(key));
    return selected.length > 0 ? selected : Object.keys(result.rows[0]).filter((key) => key !== "description").slice(0, 10);
  }, [resource, result]);
  const pages = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1;
  const filterOptions = result?.filterOptions;
  const activeCatalogFilterCount = resource === "catalog" ? Object.values(catalogFilters).filter(Boolean).length : 0;

  function updateCatalogFilter(key: keyof CatalogFilters, value: string) {
    setPage(1);
    setCatalogFilters((current) => ({ ...current, [key]: value }));
  }

  async function mutate(path: string, body: Row, success: string, method: "PATCH" | "POST" = "PATCH") {
    setBusy(path); setError(""); setNotice("");
    try {
      const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось сохранить");
      setNotice(payload.rag === "pending" ? `${success} Обновление RAG ожидает повторного запуска.` : success);
      setPendingRagId(payload.rag === "pending" ? String(payload.row?.id ?? "") : "");
      setEditing(null); setReload((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось сохранить");
    } finally { setBusy(""); }
  }

  async function retryRag() {
    if (!pendingRagId) return;
    setBusy("rag"); setError("");
    try {
      const response = await fetch(`/api/admin/content/catalog/${encodeURIComponent(pendingRagId)}/rag`, { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось обновить RAG");
      if (payload.rag === "updated") { setNotice("RAG успешно обновлён."); setPendingRagId(""); }
      else setNotice("RAG пока недоступен. Попробуйте повторить позже.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Не удалось обновить RAG"); }
    finally { setBusy(""); }
  }

  async function openTrip(id: string) {
    setBusy(id); setError("");
    try {
      const response = await fetch(`/api/admin/resources/trips/${encodeURIComponent(id)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось загрузить поездку");
      setDetails({ title: "Полная карточка поездки", data: payload });
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Ошибка"); }
    finally { setBusy(""); }
  }

  function showRowDetails(row: Row) {
    const rowTitle = String(row.name ?? row.title ?? row.event_name ?? row.object_name ?? row.email ?? row.id ?? "Запись");
    setDetails({ title: rowTitle, data: { [resource]: row } });
  }

  function actions(row: Row) {
    const id = String(row.id ?? "");
    if (resource === "trips") return <div className="vandrouka-action-group"><button className="vandrouka-button is-secondary is-small" type="button" disabled={busy === id} onClick={() => openTrip(id)}>Подробнее</button><button className="vandrouka-button is-primary is-small" type="button" onClick={() => setEditing({
      ...row,
      start_date: String(row.start_date ?? "").slice(0, 10),
      end_date: String(row.end_date ?? "").slice(0, 10),
    })}>Изменить</button></div>;
    if (resource === "messages") return <button className={`vandrouka-button ${row.is_deleted ? "is-secondary" : "is-danger-ghost"} is-small`} type="button" disabled={Boolean(busy)} onClick={() => mutate(`/api/admin/moderation/messages/${encodeURIComponent(id)}`, { isDeleted: !row.is_deleted }, row.is_deleted ? "Сообщение восстановлено." : "Сообщение скрыто.")}>{row.is_deleted ? "Восстановить" : "Скрыть"}</button>;
    if (resource === "escort-requests") return <select className="vandrouka-inline-select" value={String(row.status)} disabled={Boolean(busy)} onChange={(event) => mutate(`/api/admin/operations/escort-requests/${encodeURIComponent(id)}`, { status: event.target.value }, "Статус заявки обновлён.")}><option value="new">Новая</option><option value="processing">В работе</option><option value="done">Выполнена</option><option value="closed">Закрыта</option></select>;
    if (resource === "partner-requests") return <div className="vandrouka-action-group"><button className="vandrouka-button is-secondary is-small" type="button" onClick={() => showRowDetails(row)}>Подробнее</button><select className="vandrouka-inline-select" value={String(row.status)} disabled={Boolean(busy)} onChange={(event) => mutate(`/api/admin/operations/partner-requests/${encodeURIComponent(id)}`, { status: event.target.value }, "Статус партнёрской заявки обновлён.")}><option value="new">Новая</option><option value="processing">В работе</option><option value="approved">Одобрена</option><option value="rejected">Отклонена</option><option value="closed">Закрыта</option></select></div>;
    if (resource === "catalog") {
      const archived = String(row.content_status ?? "") === "archived";
      return <div className="vandrouka-action-group"><button className="vandrouka-button is-primary is-small" type="button" onClick={() => setEditing(prepareEditingRow(resource, row))}>Изменить</button><button className={`vandrouka-button ${archived ? "is-secondary" : "is-danger-ghost"} is-small`} type="button" disabled={Boolean(busy)} onClick={() => mutate(`/api/admin/content/catalog/${encodeURIComponent(id)}`, archived ? { isActive: false, contentStatus: "draft" } : { isActive: false, contentStatus: "archived" }, archived ? "Место возвращено в черновики." : "Место отправлено в архив.")}>{archived ? "В черновик" : "В архив"}</button></div>;
    }
    if (editorFields[resource]) return <button className="vandrouka-button is-primary is-small" type="button" onClick={() => setEditing(prepareEditingRow(resource, row))}>Изменить</button>;
    return <button className="vandrouka-button is-secondary is-small" type="button" onClick={() => showRowDetails(row)}>Подробнее</button>;
  }

  const isNew = Boolean(editing?._new);
  const activeEditorFields = editing ? (editorFields[resource] ?? []).filter((field) => !(isNew && field.hideOnCreate)) : [];

  return <main className="vandrouka-admin-page">
    <header className="vandrouka-admin-heading">
      <div><h1>{meta.title}</h1><p>{meta.description}</p></div>
      <div className="vandrouka-admin-heading-actions">
        {resource === "news" && <button className="vandrouka-button is-primary" type="button" onClick={() => setEditing({ _new: true, tag: "", title: "", summary: "", image: "", position: 0, is_published: true })}>Добавить новость</button>}
        {resource === "catalog" && <button className="vandrouka-button is-primary" type="button" onClick={() => setEditing({ _new: true, name: "", name_en: "", description: "", category: "culture", theme_tags: ["sightseeing"], aliases: "", unesco_status: "none", protected_area_tags: [], alesya_enabled: true, city: "", region: "", address: "", rating: 0, price: "", entry_fee: "", duration: "", working_hours: "", source_reference: "admin-manual", source_url: "", lat: "", lng: "", content_status: "draft" })}>Добавить место</button>}
        <a className="vandrouka-button is-secondary" href={exportHref}>Экспорт CSV</a>
      </div>
    </header>

    <div className="vandrouka-toolbar-row">
      <form className="vandrouka-search" onSubmit={(event) => { event.preventDefault(); setPage(1); setSubmitted(query.trim()); }}>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Поиск: ${meta.title.toLowerCase()}`} />
        <button className="vandrouka-button is-primary" type="submit">Найти</button>
        {submitted && <button className="vandrouka-button is-secondary" type="button" onClick={() => { setQuery(""); setSubmitted(""); setPage(1); }}>Сбросить поиск</button>}
      </form>
    </div>

    {resource === "catalog" && <section className="vandrouka-catalog-filters" aria-label="Фильтры каталога мест">
      <div className="vandrouka-catalog-filters-heading">
        <div><strong>Фильтры каталога</strong><span>По тем же признакам, которые видны в таблице. По названию используйте поиск выше.</span></div>
        {activeCatalogFilterCount > 0 && <button className="vandrouka-button is-secondary is-small" type="button" onClick={() => { setCatalogFilters({ ...EMPTY_CATALOG_FILTERS }); setPage(1); }}>Сбросить фильтры ({activeCatalogFilterCount})</button>}
      </div>
      <div className="vandrouka-catalog-filter-grid">
        <CatalogFilterSelect label="Категория" value={catalogFilters.category} onChange={(value) => updateCatalogFilter("category", value)} options={(filterOptions?.categories?.length ? filterOptions.categories : Object.keys(categoryLabels)).map((value) => ({ label: categoryLabels[value] ?? value, value }))} />
        <CatalogFilterSelect label="Город" value={catalogFilters.city} onChange={(value) => updateCatalogFilter("city", value)} options={(filterOptions?.cities ?? []).map((value) => ({ label: value, value }))} />
        <CatalogFilterSelect label="Область" value={catalogFilters.region} onChange={(value) => updateCatalogFilter("region", value)} options={(filterOptions?.regions ?? []).map((value) => ({ label: value, value }))} />
        <CatalogFilterSelect label="ЮНЕСКО" value={catalogFilters.unesco} onChange={(value) => updateCatalogFilter("unesco", value)} options={[
          { label: unescoLabels.none, value: "none" },
          ...(filterOptions?.unescoStatuses ?? []).map((value) => ({ label: unescoLabels[value] ?? value, value })),
        ]} />
        <CatalogFilterSelect label="Публикация" value={catalogFilters.contentStatus} onChange={(value) => updateCatalogFilter("contentStatus", value)} options={(filterOptions?.contentStatuses ?? ["draft", "pending", "published", "rejected", "archived"]).map((value) => ({ label: statusLabels[value] ?? value, value }))} />
        <CatalogFilterSelect label="Активно" value={catalogFilters.active} onChange={(value) => updateCatalogFilter("active", value)} options={[{ label: "Да", value: "yes" }, { label: "Нет", value: "no" }]} />
        <CatalogFilterSelect label="Фото" value={catalogFilters.photo} onChange={(value) => updateCatalogFilter("photo", value)} options={[{ label: "Есть", value: "yes" }, { label: "Нет", value: "no" }]} />
        <CatalogFilterSelect label="Кандидаты фото" value={catalogFilters.candidates} onChange={(value) => updateCatalogFilter("candidates", value)} options={[{ label: "Есть кандидаты", value: "yes" }, { label: "Нет кандидатов", value: "no" }]} />
        <CatalogFilterSelect label="RAG" value={catalogFilters.rag} onChange={(value) => updateCatalogFilter("rag", value)} options={[
          { label: "Не задан", value: "none" },
          ...(filterOptions?.ragStatuses ?? []).map((value) => ({ label: statusLabels[value] ?? value, value })),
        ]} />
      </div>
    </section>}

    {error && <div className="vandrouka-admin-error" role="alert">{error}</div>}
    {notice && <div className="vandrouka-admin-notice"><span>{notice}</span>{pendingRagId && <button className="vandrouka-button is-success" type="button" disabled={busy === "rag"} onClick={retryRag}>Повторить RAG</button>}</div>}
    {!result && !error && <p className="vandrouka-loading">Загрузка…</p>}
    {result && <>
      <div className="vandrouka-table-wrap"><table><thead><tr>{columns.map((column) => <th key={column}>{columnLabels[column] ?? column.replaceAll("_", " ")}</th>)}<th className="vandrouka-actions-column">Действия</th></tr></thead><tbody>{result.rows.map((row, index) => <tr key={String(row.id ?? row.trip_id ?? `${page}-${index}`)}>{columns.map((column) => <td key={column} title={typeof row[column] === "string" ? String(row[column]) : undefined}>{renderCell(column, row[column])}</td>)}<td className="vandrouka-row-action">{actions(row)}</td></tr>)}</tbody></table>{result.rows.length === 0 && <p className="vandrouka-empty">Записей нет</p>}</div>
      <footer className="vandrouka-pagination"><span>Всего: {result.total}</span><button className="vandrouka-button is-secondary is-small" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Назад</button><span>{page} / {pages}</span><button className="vandrouka-button is-secondary is-small" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Вперёд</button></footer>
    </>}

    {details && <DetailsPanel title={details.title} data={details.data} onClose={() => setDetails(null)} />}
    {editing && <div className="vandrouka-drawer-backdrop" onMouseDown={() => setEditing(null)}><aside className="vandrouka-drawer vandrouka-editor" onMouseDown={(event) => event.stopPropagation()}>
      <header><div><h2>{isNew ? (resource === "catalog" ? "Новое место" : resource === "news" ? "Новая новость" : "Добавить запись") : "Изменить запись"}</h2><p>{resource === "catalog" ? "Заполните карточку по разделам. Технические поля и источники не показываются посетителю сайта." : meta.title}</p></div><button className="vandrouka-button is-secondary" type="button" onClick={() => setEditing(null)}>Закрыть</button></header>
      <form onSubmit={(event) => {
        event.preventDefault();
        const id = String(editing.id ?? "");
        const path = resource === "news" ? (isNew ? "/api/admin/content/news" : `/api/admin/content/news/${encodeURIComponent(id)}`) : resource === "catalog" ? (isNew ? "/api/admin/content/catalog" : `/api/admin/content/catalog/${encodeURIComponent(id)}`) : `/api/admin/operations/${resource}/${encodeURIComponent(id)}`;
        const success = resource === "catalog" ? (isNew ? "Черновик места создан." : "Место сохранено.") : resource === "news" ? "Новость сохранена." : resource === "users" ? "Пользователь сохранён." : "Поездка сохранена.";
        void mutate(path, patchBody(resource, editing, isNew), success, isNew ? "POST" : "PATCH");
      }}>
        {Boolean(editing._corruptedName) && <div className="vandrouka-editor-warning">Имя в этой старой записи было повреждено кодировкой. Введите корректное имя и сохраните запись. При следующем входе через Google имя также восстановится автоматически.</div>}
        {isNew && resource === "catalog" && <div className="vandrouka-editor-info">Сначала сохраните карточку как черновик. После этого откройте её снова, выберите проверенную фотографию и только затем переводите в публикацию.</div>}
        <div className="vandrouka-editor-sections">{(editorSections[resource] ?? [{ key: "main", title: "Данные" }]).map((section) => {
          const fields = activeEditorFields.filter((field) => field.section === section.key);
          if (fields.length === 0) return null;
          return <section className="vandrouka-editor-section" key={section.key}>
            <div className="vandrouka-editor-section-heading"><h3>{section.title}</h3>{section.description && <p>{section.description}</p>}</div>
            <div className="vandrouka-editor-grid">{fields.map((field) => <EditorFieldControl key={field.key} field={field} editing={editing} setEditing={setEditing} />)}</div>
          </section>;
        })}</div>
        <div className="vandrouka-editor-actions"><button className="vandrouka-button is-secondary" type="button" onClick={() => setEditing(null)}>Отмена</button><button className="vandrouka-button is-primary" type="submit" disabled={Boolean(busy)}>{busy ? "Сохраняем…" : isNew ? "Сохранить черновик" : "Сохранить изменения"}</button></div>
      </form>
      {resource === "catalog" && !isNew && editing.id && <><CatalogCurrentPhoto row={editing} /><CatalogPhotoCandidatesPanel catalogId={String(editing.id)} onChanged={(message) => { setNotice(message); setReload((value) => value + 1); }} /></>}
    </aside></div>}
  </main>;
}
