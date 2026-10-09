"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { catalogPhotoApiUrl } from "@/lib/catalogPhoto";
import { formatVisitDuration, visitMinutes } from "@/lib/catalogVisit";
import AdminRelationshipGroups from "./AdminRelationshipGroups";

const resources: Record<string, { title: string; description: string }> = {
  users: { title: "Пользователи", description: "Живые аккаунты без паролей, токенов и закрытых security-полей." },
  trips: { title: "Поездки", description: "Основные данные поездки и полная карточка маршрута, бюджета, календаря, задач и участников." },
  messages: { title: "Сообщения", description: "Личные данные. Доступ только администраторам и модераторам; удаление мягкое." },
  members: { title: "Участники поездок", description: "Роли и статусы участников поездок." },
  friends: { title: "Друзья", description: "Связи пользователей без приватных профилей. Изменение дружбы выполняется через пользовательский flow, чтобы сохранить двустороннюю консистентность." },
  bookings: { title: "Бронирования", description: "Бронирования поездок. Записи доступны для диагностики; изменение выполняется через поездку, потому что подтверждение синхронизируется с бюджетом и календарём." },
  notifications: { title: "Уведомления", description: "Системные и пользовательские уведомления. Можно просмотреть доставку и состояние прочтения." },
  "escort-requests": { title: "Заявки сопровождения", description: "Заявки на сопровождение поездок и их рабочие статусы." },
  "partner-requests": { title: "Заявки партнёров", description: "Заявки на добавление объектов в каталог и мероприятий в календарь." },
  "billing-payments": { title: "Платежи", description: "Неизменяемый финансовый журнал: тариф, способ, сумма, статус и связанный пользователь или поездка. Ручное редактирование банковской истории намеренно запрещено." },
  "billing-subscriptions": { title: "Подписки", description: "Активные и завершённые подписки пользователей и групп. Изменения выполняются только биллинговым flow, чтобы не обходить проверку прав доступа и платежей." },
  news: { title: "Новости", description: "Публикации из авторитетной таблицы news_articles." },
  catalog: { title: "Каталог мест", description: "Канонические туристические места Беларуси. Сохранение карточки запускает обновление RAG Алеси." },
  "rag-health": { title: "Состояние RAG", description: "Количество индексных фрагментов; embeddings и исходный текст скрыты." },
  audit: { title: "Журнал действий", description: "Доступен только суперадминистратору." },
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
  paid_by_email: "Оплатил", split_with: "Разделено между", transport_mode: "Транспорт", offer_id: "ID предложения",
  action_url: "Ссылка", read_at: "Прочитано", email_sent_at: "Email отправлен", email_error: "Ошибка email", event_at: "Событие", message: "Сообщение",
  current_period_end: "Окончание периода", auto_renew: "Автопродление", source_payment_id: "Платёж-основание",
  cancelled_at: "Отменено", unesco_status: "ЮНЕСКО", content_status: "Публикация", rag_status: "RAG",
  alesya_enabled: "Алеся",
};

const sectionLabels: Record<string, string> = {
  trip: "Поездка", members: "Участники", route: "Маршрут", budget: "Бюджет",
  calendar: "Календарь", tasks: "Задачи", invites: "Приглашения", locations: "Места",
};

const preferredColumns: Record<string, string[]> = {
  users: ["email", "name", "is_verified", "profile_complete", "created_at"],
  trips: ["name", "owner_email", "start_date", "end_date", "members", "route_stops", "total_budget", "currency", "workspace_mode"],
  messages: ["trip", "author", "author_email", "text", "type", "is_deleted", "created_at"],
  members: ["trip", "email", "name", "role", "status", "location", "joined_at"],
  invites: ["trip", "email", "status", "sent_at"],
  friends: ["user_email", "friend_email", "note", "shared_count", "created_at"],
  bookings: ["trip", "title", "type", "category", "amount", "currency", "status", "paid_by_email", "created_at"],
  notifications: ["user_email", "trip", "type", "title", "message", "read_at", "email_sent_at", "created_at"],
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
  type?: "text" | "number" | "date" | "datetime-local" | "select" | "toggle" | "textarea" | "multiselect" | "duration-range";
  options?: FieldOption[];
  description?: string;
  placeholder?: string;
  wide?: boolean;
  min?: number;
  max?: number;
  step?: number;
  hideOnCreate?: boolean;
  uploadKind?: "image" | "video" | "media";
};
type EditorSection = { key: string; title: string; description?: string };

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
  // User fields are rendered flat, without redundant section cards.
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
    { key: "main", title: "Основная информация", description: "Полное содержимое карточки на всех поддерживаемых языках." },
    { key: "taxonomy", title: "Тематики и Алеся", description: "Тематики, fallback локалей и участие карточки в RAG Алеси." },
    { key: "location", title: "Местоположение", description: "Адрес, координаты и источник геокодинга." },
    { key: "visit", title: "Посещение", description: "Оценка из 5, цены в четырёх валютах и время посещения." },
    { key: "source", title: "Источник данных", description: "Происхождение карточки и сроки актуальности данных." },
    { key: "photoRights", title: "Источник и лицензия фото", description: "Проверьте страницу-источник, атрибуцию, лицензию и дату проверки перед публикацией фотографии." },
    { key: "publication", title: "Публикация", description: "Опубликованная карточка должна иметь координаты, источник, локали/fallback и подтверждённое фото." },
  ],
};

const editorFields: Record<string, EditorField[]> = {
  users: [
    { key: "name", label: "Имя", section: "main", wide: true },
    { key: "is_verified", label: "Email подтверждён", section: "main", type: "toggle", wide: true, description: "Разрешает обычный вход без повторной верификации email." },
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
    { key: "image", label: "Изображение", section: "visual", wide: true, placeholder: "https://...", uploadKind: "image", description: "Загрузите изображение или укажите HTTPS URL / внутренний путь." },
    { key: "position", label: "Порядок показа", section: "publication", type: "number", min: 0, description: "Чем меньше число, тем выше новость в списке. Обычно менять не нужно." },
    { key: "is_published", label: "Показывать новость", section: "publication", type: "toggle", description: "Включите после финальной проверки текста и изображения." },
  ],
  catalog: [
    { key: "name", label: "Название (основное)", section: "main", wide: true },
    { key: "name_ru", label: "Название RU", section: "main", wide: true },
    { key: "name_be", label: "Название BE", section: "main", wide: true },
    { key: "name_en", label: "Название EN", section: "main", wide: true },
    { key: "name_zh", label: "Название ZH", section: "main", wide: true },
    { key: "description", label: "Описание (основное)", section: "main", type: "textarea", wide: true },
    { key: "description_ru", label: "Описание RU", section: "main", type: "textarea", wide: true },
    { key: "description_be", label: "Описание BE", section: "main", type: "textarea", wide: true },
    { key: "description_en", label: "Описание EN", section: "main", type: "textarea", wide: true },
    { key: "description_zh", label: "Описание ZH", section: "main", type: "textarea", wide: true },
    { key: "category", label: "Основная категория", section: "main", type: "select", options: [
      { label: "Культура", value: "culture" }, { label: "Еда", value: "food" },
      { label: "Природа", value: "nature" }, { label: "Развлечения", value: "entertainment" },
    ] },
    { key: "source_category", label: "Категория источника", section: "main", description: "Служебная исходная классификация объекта." },

    { key: "theme_tags", label: "Тематические коллекции", section: "taxonomy", type: "multiselect", options: THEME_OPTIONS, wide: true },
    { key: "aliases", label: "Другие названия", section: "taxonomy", wide: true, description: "Через запятую: исторические названия и варианты написания." },
    { key: "unesco_status", label: "Статус ЮНЕСКО", section: "taxonomy", type: "select", options: [
      { label: "Нет", value: "none" }, { label: "Всемирное наследие", value: "world-heritage" },
      { label: "Предварительный список", value: "tentative" }, { label: "Нематериальное наследие", value: "intangible" },
    ] },
    { key: "protected_area_tags", label: "Охраняемая территория", section: "taxonomy", type: "multiselect", options: PROTECTED_OPTIONS, wide: true },
    { key: "locale_fallbacks", label: "Fallback языков", section: "taxonomy", type: "multiselect", wide: true, description: "Если перевод отсутствует, разрешите использовать основной русский текст для выбранной локали.", options: [
      { label: "RU", value: "ru" }, { label: "BE", value: "be" }, { label: "EN", value: "en" }, { label: "ZH", value: "zh" },
    ] },
    { key: "alesya_enabled", label: "Использовать карточку в Алесе", section: "taxonomy", type: "toggle", wide: true },

    { key: "city", label: "Город / населённый пункт", section: "location" },
    { key: "region", label: "Область", section: "location" },
    { key: "address", label: "Адрес", section: "location", wide: true },
    { key: "lat", label: "Широта", section: "location", type: "number", min: 51.2, max: 56.3, step: 0.000001 },
    { key: "lng", label: "Долгота", section: "location", type: "number", min: 23.1, max: 32.8, step: 0.000001 },

    { key: "rating", label: "Рейтинг из 5", section: "visit", type: "number", min: 0, max: 5, step: 0.1, description: "Введите число от 0 до 5 вручную, например 4.7. Ноль означает отсутствие рейтинга." },
    { key: "entry_fee", label: "Вход, BYN", section: "visit", type: "number", min: 0, step: 0.01 },
    { key: "entry_fee_usd", label: "Вход, USD", section: "visit", type: "number", min: 0, step: 0.01 },
    { key: "entry_fee_eur", label: "Вход, EUR", section: "visit", type: "number", min: 0, step: 0.01 },
    { key: "entry_fee_cny", label: "Вход, CNY", section: "visit", type: "number", min: 0, step: 0.01 },
    { key: "duration_range", label: "Время посещения", section: "visit", type: "duration-range", wide: true, description: "Диапазон: «от» и «до» в одной единице. Например, 60–90 минут → 1 час – 1 час 30 минут." },

    { key: "source_reference", label: "Источник / примечание", section: "source", wide: true },
    { key: "source_url", label: "URL источника", section: "source", wide: true, placeholder: "https://..." },
    { key: "source_fetched_at", label: "Источник получен", section: "source", type: "datetime-local" },
    { key: "source_verified_at", label: "Источник проверен", section: "source", type: "datetime-local" },
    { key: "last_verified_at", label: "Карточка проверена", section: "source", type: "datetime-local" },
    { key: "stale_after", label: "Считать устаревшей после", section: "source", type: "datetime-local" },

    { key: "photo_source_url", label: "Страница-источник фото", section: "photoRights", wide: true, placeholder: "https://..." },
    { key: "photo_attribution", label: "Атрибуция", section: "photoRights", wide: true },
    { key: "photo_license_code", label: "Код лицензии", section: "photoRights", placeholder: "cc-by-sa-4.0 / proprietary-approved" },
    { key: "photo_license_url", label: "Ссылка на лицензию", section: "photoRights", wide: true, placeholder: "https://..." },
    { key: "photo_verified_at", label: "Права проверены", section: "photoRights", type: "datetime-local" },
    { key: "photo_approved", label: "Фото подтверждено", section: "photoRights", type: "toggle", wide: true },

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

function toDateTimeInput(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function toIsoOrNull(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function nullText(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text || null;
}

function nullableNumber(value: unknown): number | null {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function prepareEditingRow(resource: string, row: Row): Row {
  if (resource === "catalog") {
    const dateKeys = [
      "rating_verified_at", "entry_fee_verified_at", "duration_verified_at", "working_hours_verified_at",
      "source_fetched_at", "source_verified_at", "last_verified_at", "stale_after", "photo_verified_at",
    ];
    const prepared: Row = {
      ...row,
      theme_tags: csvValues(row.theme_tags),
      aliases: csvValues(row.aliases).join(", "),
      protected_area_tags: csvValues(row.protected_area_tags),
      locale_fallbacks: csvValues(row.locale_fallbacks),
      unesco_status: row.unesco_status || "none",
      source_reference: row.source_reference || "",
      source_url: row.source_url || "",
      working_hours: row.working_hours || "",
      address: row.address || "",
      duration_min_input: row.duration_minutes ?? "",
      duration_max_input: row.duration_max_minutes ?? "",
      duration_unit_input: "minutes",
      duration_touched: false,
    };
    for (const key of dateKeys) prepared[key] = toDateTimeInput(row[key]);
    return prepared;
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
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split("-");
    return `${day}.${month}.${year}`;
  }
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
  indexed: "В индексе", error: "Ошибка", solo: "Личная", group: "Групповая", planning: "Planning",
};

function statusTone(value: string): string {
  if (["published", "approved", "verified", "done", "active", "paid", "indexed"].includes(value)) return "is-success";
  if (["pending", "needs-review", "processing", "new", "draft"].includes(value)) return "is-warning";
  if (["rejected", "error", "cancelled"].includes(value)) return "is-danger";
  if (["archived", "historical", "closed", "refunded"].includes(value)) return "is-muted";
  return "is-neutral";
}

function renderCell(column: string, value: unknown, resource: string) {
  if (resource === "trips" && (column === "start_date" || column === "end_date")) {
    const day = adminTripDate(value);
    if (!day) return "—";
    const [year, month, date] = day.split("-");
    return `${date}.${month}.${year}`;
  }
  if (typeof value === "boolean") {
    return <span className={`vandrouka-status-pill ${value ? "is-success" : "is-muted"}`}>{value ? "Да" : "Нет"}</span>;
  }
  const raw = String(value ?? "");
  if (["status", "content_status", "rag_status", "workspace_mode"].includes(column) && raw) {
    return <span className={`vandrouka-status-pill ${statusTone(raw)}`}>{resource === "members" && column === "status" && raw === "ready" ? "Finished" : (statusLabels[raw] ?? raw)}</span>;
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

/** PostgreSQL DATE is a calendar day, not a local/UTC timestamp. */
function adminTripDate(value: unknown): string | null {
  if (value == null || value === "") return null;
  const text = String(value);
  const match = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(text);
  return match?.[1] ?? null;
}

function patchBody(resource: string, row: Row, isNew = false) {
  if (resource === "users") return {
    name: row.name,
    isVerified: Boolean(row.is_verified),
  };
  if (resource === "trips") return {
    name: row.name,
    startDate: adminTripDate(row.start_date),
    endDate: adminTripDate(row.end_date),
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
      name: String(row.name ?? "").trim(),
      nameRu: nullText(row.name_ru),
      nameEn: nullText(row.name_en),
      nameBe: nullText(row.name_be),
      nameZh: nullText(row.name_zh),
      description: String(row.description ?? "").trim(),
      descriptionRu: nullText(row.description_ru),
      descriptionEn: nullText(row.description_en),
      descriptionBe: nullText(row.description_be),
      descriptionZh: nullText(row.description_zh),
      localeFallbacks: csvValues(row.locale_fallbacks),
      category: row.category,
      sourceCategory: nullText(row.source_category),
      city: nullText(row.city),
      region: nullText(row.region),
      address: nullText(row.address),

      themeTags: csvValues(row.theme_tags),
      aliases: csvValues(row.aliases),
      unescoStatus: row.unesco_status && row.unesco_status !== "none" ? row.unesco_status : null,
      protectedAreaTags: csvValues(row.protected_area_tags),
      alesyaEnabled: Boolean(row.alesya_enabled),
      rating: row.rating === "" || row.rating == null ? 0 : Number(row.rating),
      entryFeeUsd: nullableNumber(row.entry_fee_usd),
      entryFeeEur: nullableNumber(row.entry_fee_eur),
      entryFeeCny: nullableNumber(row.entry_fee_cny),
      ratingSourceUrl: nullText(row.rating_source_url),
      ratingScale: nullableNumber(row.rating_scale),
      ratingCount: nullableNumber(row.rating_count),
      ratingVerifiedAt: toIsoOrNull(row.rating_verified_at),
      price: String(row.price ?? ""),
      entryFee: nullableNumber(row.entry_fee),
      entryFeeSourceUrl: nullText(row.entry_fee_source_url),
      entryFeeSourceReference: nullText(row.entry_fee_source_reference),
      entryFeeVerifiedAt: toIsoOrNull(row.entry_fee_verified_at),
      duration: !row.duration_touched ? String(row.duration ?? "")
        : formatVisitDuration(visitMinutes(row.duration_min_input, row.duration_unit_input === "hours" ? "hours" : "minutes"), visitMinutes(row.duration_max_input, row.duration_unit_input === "hours" ? "hours" : "minutes")),
      durationMinutes: !row.duration_touched ? nullableNumber(row.duration_minutes) : visitMinutes(row.duration_min_input, row.duration_unit_input === "hours" ? "hours" : "minutes"),
      durationMaxMinutes: !row.duration_touched ? nullableNumber(row.duration_max_minutes) : visitMinutes(row.duration_max_input, row.duration_unit_input === "hours" ? "hours" : "minutes"),
      durationSource: nullText(row.duration_source),
      durationVerifiedAt: toIsoOrNull(row.duration_verified_at),
      workingHours: nullText(row.working_hours),
      workingHoursSourceUrl: nullText(row.working_hours_source_url),
      workingHoursSourceReference: nullText(row.working_hours_source_reference),
      workingHoursVerifiedAt: toIsoOrNull(row.working_hours_verified_at),
      sourceReference: nullText(row.source_reference) ?? "admin-manual",
      sourceUrl: nullText(row.source_url),
      sourceFetchedAt: toIsoOrNull(row.source_fetched_at),
      sourceVerifiedAt: toIsoOrNull(row.source_verified_at),
      lastVerifiedAt: toIsoOrNull(row.last_verified_at),
      staleAfter: toIsoOrNull(row.stale_after),
      photoSourceUrl: nullText(row.photo_source_url),
      photoAttribution: nullText(row.photo_attribution),
      photoLicenseCode: nullText(row.photo_license_code),
      photoLicenseUrl: nullText(row.photo_license_url),
      photoVerifiedAt: toIsoOrNull(row.photo_verified_at),
      photoApproved: Boolean(row.photo_approved),
      lat: Number(row.lat),
      lng: Number(row.lng),
    };
    if (isNew) {
      // The create endpoint intentionally writes a safe draft. Advanced metadata is
      // applied immediately afterwards through the normal validated PATCH endpoint.
      return {
        name: base.name,
        description: base.description,
        category: base.category,
        city: base.city,
        region: base.region,
        address: base.address,
        themeTags: base.themeTags,
        aliases: base.aliases,
        unescoStatus: base.unescoStatus,
        protectedAreaTags: base.protectedAreaTags,
        alesyaEnabled: base.alesyaEnabled,
        rating: base.rating,
        price: base.price,
        entryFee: base.entryFee,
        duration: base.duration,
        workingHours: base.workingHours,
        sourceReference: base.sourceReference,
        sourceUrl: base.sourceUrl,
        lat: base.lat,
        lng: base.lng,
      };
    }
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
  const id = String(row.id ?? "").trim();
  const image = Boolean(row.has_photo) && id ? catalogPhotoApiUrl(id) : "";
  const source = String(row.photo_source_url ?? "").trim();
  return <section className="vandrouka-current-photo">
    <div className="vandrouka-editor-section-heading"><h3>Текущая фотография</h3><p>Превью фотографии, которая сейчас привязана к карточке.</p></div>
    {image ? <div className="vandrouka-current-photo-card">
      <img src={image} alt={String(row.name ?? "Фото объекта")} />
      <div>
        <strong>{String(row.photo_license_code ?? "Лицензия не указана")}</strong>
        <small>{String(row.photo_attribution ?? "Атрибуция не указана")}</small>
        {source && <a href={source} target="_blank" rel="noopener noreferrer">Открыть источник ↗</a>}
      </div>
    </div> : <div className="vandrouka-photo-empty">У карточки пока нет фотографии.</div>}
  </section>;
}

function EditorFieldControl({ field, editing, setEditing }: { field: EditorField; editing: Row; setEditing: (row: Row) => void }) {
  const value = editing[field.key];
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function uploadFieldFile() {
    if (!uploadFile || !field.uploadKind) return;
    setUploadBusy(true);
    setUploadError("");
    try {
      const body = new FormData();
      body.set("file", uploadFile);
      const response = await fetch("/api/admin/content/media-upload", { method: "POST", body });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "Не удалось загрузить файл");
      setEditing({ ...editing, [field.key]: String(payload.url ?? "") });
      setUploadFile(null);
    } catch (caught) {
      setUploadError(caught instanceof Error ? caught.message : "Не удалось загрузить файл");
    } finally {
      setUploadBusy(false);
    }
  }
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
            const newTags = Array.from(next);
            const possibleStatus = String(editing.unesco_status ?? "");
            const statusTag = `unesco-${possibleStatus}`;
            setEditing({ ...editing, [field.key]: newTags, ...(field.key === "theme_tags" && possibleStatus !== "none" && !newTags.includes(statusTag) ? { unesco_status: "none" } : {}) });
          }}
        >{option.label}</button>;
      })}</div>
    </div>;
  }

  const common = {
    value: String(value ?? ""),
    onChange: (next: string) => {
      if (field.key === "unesco_status") {
        const tags = csvValues(editing.theme_tags).filter((tag) => !["unesco-intangible", "unesco-tentative", "unesco-world-heritage"].includes(tag));
        if (next !== "none" && next) tags.push(`unesco-${next}`);
        setEditing({ ...editing, unesco_status: next, theme_tags: tags });
      } else setEditing({ ...editing, [field.key]: next });
    },
  };
  if (field.type === "duration-range") {
    const unit = editing.duration_unit_input === "hours" ? "hours" : "minutes";
    const start = visitMinutes(editing.duration_min_input, unit);
    const end = visitMinutes(editing.duration_max_input, unit);
    const changeUnit = (next: "hours" | "minutes") => {
      const factor = next === "hours" ? 1 / 60 : 60;
      const converted = (value: unknown) => value == null || value === "" ? "" : String(Math.round(Number(value) * factor * 100) / 100);
      setEditing({ ...editing, duration_touched: true, duration_unit_input: next, duration_min_input: converted(editing.duration_min_input), duration_max_input: converted(editing.duration_max_input) });
    };
    return <div className="vandrouka-editor-field is-wide vandrouka-duration-editor">
      <span className="vandrouka-field-label">{field.label}</span>
      <small>{field.description}</small>
      <div className="vandrouka-duration-fields">
        <label>От<input type="number" inputMode="decimal" min="0" step={unit === "hours" ? "0.5" : "1"} value={String(editing.duration_min_input ?? "")} placeholder="От" onChange={(event) => setEditing({ ...editing, duration_touched: true, duration_min_input: event.target.value })} /></label>
        <label>До<input type="number" inputMode="decimal" min="0" step={unit === "hours" ? "0.5" : "1"} value={String(editing.duration_max_input ?? "")} placeholder="До" onChange={(event) => setEditing({ ...editing, duration_touched: true, duration_max_input: event.target.value })} /></label>
        <label>Единица<select value={unit} onChange={(event) => changeUnit(event.target.value as "hours" | "minutes")}><option value="minutes">Минуты</option><option value="hours">Часы</option></select></label>
      </div>
      {start != null && end != null && end < start && <small role="alert" className="vandrouka-inline-upload-error">Значение «до» должно быть не меньше значения «от»</small>}
      <small className="vandrouka-duration-preview">{formatVisitDuration(start, end) || "Продолжительность не указана"}</small>
    </div>;
  }
  return <div className={`vandrouka-editor-field ${field.wide ? "is-wide" : ""}`}>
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
          inputMode={field.type === "number" ? "decimal" : undefined}
          value={common.value}
          placeholder={field.placeholder}
          onChange={(event) => common.onChange(event.target.value)}
        />}
    {field.uploadKind && <span className="vandrouka-inline-upload">
      <input
        type="file"
        accept={field.uploadKind === "image" ? "image/jpeg,image/png,image/webp" : field.uploadKind === "video" ? "video/mp4,video/webm" : "image/jpeg,image/png,image/webp,video/mp4,video/webm"}
        disabled={uploadBusy}
        onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
      />
      <button className="vandrouka-button is-secondary is-small" type="button" disabled={!uploadFile || uploadBusy} onClick={() => void uploadFieldFile()}>{uploadBusy ? "Загрузка…" : "Загрузить"}</button>
      {uploadFile && <small>{uploadFile.name}</small>}
      {uploadError && <small className="vandrouka-inline-upload-error">{uploadError}</small>}
    </span>}
  </div>;
}

export default function ResourceBrowser() {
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ message: string; version: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [pendingRagId, setPendingRagId] = useState("");
  const [busy, setBusy] = useState("");
  const [details, setDetails] = useState<{ title: string; data: unknown } | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [catalogPhotoFile, setCatalogPhotoFile] = useState<File | null>(null);
  const [catalogPhotoPreview, setCatalogPhotoPreview] = useState("");

  function showToast(message: string) {
    setToast((current) => ({ message, version: (current?.version ?? 0) + 1 }));
  }

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(timeout);
  }, [toast?.version]);

  useEffect(() => {
    if (!catalogPhotoFile) {
      setCatalogPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(catalogPhotoFile);
    setCatalogPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [catalogPhotoFile]);

  useEffect(() => {
    setPage(1);
    setSubmitted("");
    setQuery("");
    setCatalogFilters({ ...EMPTY_CATALOG_FILTERS });
    setResult(null);
    setEditing(null);
    setCatalogPhotoFile(null);
  }, [resource]);

  const requestQuery = useMemo(() => {
    const search = new URLSearchParams({ page: String(page), limit: "50", q: submitted });
    if (resource === "catalog") {
      Object.entries(catalogFilters).forEach(([key, value]) => {
        if (value) search.set(key, String(value));
      });
    }
    return search.toString();
  }, [resource, page, submitted, catalogFilters]);

  const exportHref = useMemo(() => {
    const search = new URLSearchParams({ format: "csv", limit: "5000", q: submitted });
    if (resource === "catalog") {
      Object.entries(catalogFilters).forEach(([key, value]) => {
        if (value) search.set(key, String(value));
      });
    }
    return `/api/admin/resources/${resource}?${search.toString()}`;
  }, [resource, submitted, catalogFilters]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    if (resource === "members" || resource === "friends") {
      setResult(null);
      setLoading(false);
      return () => controller.abort();
    }
    setError("");
    setLoading(true);
    // Keep filter option metadata available, but hide the previous rows while this request is in flight.

    void (async () => {
      try {
        const response = await fetch(`/api/admin/resources/${resource}?${requestQuery}`, { signal: controller.signal });
        if (!response.ok) throw new Error((await response.json()).error ?? "Ошибка загрузки");
        const payload = await response.json() as Result;
        if (active) setResult(payload);
      } catch (caught) {
        if (active && caught instanceof Error && caught.name !== "AbortError") setError(caught.message);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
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

  async function saveEditor() {
    if (!editing) return;
    const isNewRecord = Boolean(editing._new);
    const id = String(editing.id ?? "");
    const path = resource === "news"
      ? (isNewRecord ? "/api/admin/content/news" : `/api/admin/content/news/${encodeURIComponent(id)}`)
      : resource === "catalog"
        ? (isNewRecord ? "/api/admin/content/catalog" : `/api/admin/content/catalog/${encodeURIComponent(id)}`)
        : `/api/admin/operations/${resource}/${encodeURIComponent(id)}`;
    const success = resource === "catalog"
      ? (isNewRecord ? "Черновик места создан." : "Место сохранено.")
      : resource === "news"
        ? "Новость сохранена."
        : resource === "users"
          ? "Пользователь сохранён."
          : "Поездка сохранена.";

    if (resource === "trips") {
      const start = adminTripDate(editing.start_date);
      const end = adminTripDate(editing.end_date);
      if (start && end && end < start) {
        showToast("Дата окончания не может быть раньше даты начала");
        return;
      }
    }
    if (resource === "catalog") {
      const unit = editing.duration_unit_input === "hours" ? "hours" : "minutes";
      const from = visitMinutes(editing.duration_min_input, unit);
      const to = visitMinutes(editing.duration_max_input, unit);
      const rawFrom = String(editing.duration_min_input ?? "").trim();
      const rawTo = String(editing.duration_max_input ?? "").trim();
      if ((rawFrom && from == null) || (rawTo && to == null) || (from != null && to != null && to < from)) {
        setError("Укажите корректную длительность (от 1 минуты до 7 дней; «до» не меньше «от»).");
        return;
      }
    }
    setBusy(path);
    setError("");
    setNotice("");
    try {
      const response = await fetch(path, {
        method: isNewRecord ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody(resource, editing, isNewRecord)),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось сохранить");

      let noticeText = payload.rag === "pending"
        ? `${success} Обновление RAG ожидает повторного запуска.`
        : success;
      const createdId = String(payload.row?.id ?? id);

      if (resource === "catalog" && isNewRecord && createdId) {
        const metadataResponse = await fetch(`/api/admin/content/catalog/${encodeURIComponent(createdId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...patchBody(resource, editing, false), contentStatus: "draft", isActive: false }),
        });
        const metadataPayload = await metadataResponse.json().catch(() => ({}));
        if (!metadataResponse.ok) {
          throw new Error(`Черновик создан, но расширенные данные не сохранились: ${metadataPayload.error ?? "ошибка сохранения"}`);
        }
      }

      if (resource === "catalog" && isNewRecord && catalogPhotoFile && createdId) {
        const form = new FormData();
        form.set("photo", catalogPhotoFile);
        const photoResponse = await fetch(`/api/admin/content/catalog/${encodeURIComponent(createdId)}/photo`, {
          method: "POST",
          body: form,
        });
        const photoPayload = await photoResponse.json();
        if (!photoResponse.ok) {
          setError(`${success} Фото не загрузилось: ${photoPayload.error ?? "ошибка загрузки"}`);
          setPendingRagId(payload.rag === "pending" ? createdId : "");
          setEditing(null);
          setCatalogPhotoFile(null);
          setReload((value) => value + 1);
          return;
        }
        noticeText = `${success} Фото загружено.`;
      }

      setNotice(noticeText);
      setPendingRagId(payload.rag === "pending" ? createdId : "");
      setEditing(null);
      setCatalogPhotoFile(null);
      setReload((value) => value + 1);
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : "Не удалось сохранить");
    } finally {
      setBusy("");
    }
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
    if (resource === "trips") return <div className="vandrouka-action-group"><button className="vandrouka-button is-secondary is-small" type="button" disabled={busy === id} onClick={() => openTrip(id)}>JSON</button><button className="vandrouka-button is-primary is-small" type="button" onClick={() => setEditing({
      ...row,
      start_date: adminTripDate(row.start_date) ?? "",
      end_date: adminTripDate(row.end_date) ?? "",
    })}>Изменить</button></div>;
    if (resource === "messages") return <button className={`vandrouka-button ${row.is_deleted ? "is-secondary" : "is-danger-ghost"} is-small`} type="button" disabled={Boolean(busy)} onClick={() => mutate(`/api/admin/moderation/messages/${encodeURIComponent(id)}`, { isDeleted: !row.is_deleted }, row.is_deleted ? "Сообщение восстановлено." : "Сообщение скрыто.")}>{row.is_deleted ? "Восстановить" : "Скрыть"}</button>;
    if (resource === "escort-requests") return <select className="vandrouka-inline-select" value={String(row.status)} disabled={Boolean(busy)} onChange={(event) => mutate(`/api/admin/operations/escort-requests/${encodeURIComponent(id)}`, { status: event.target.value }, "Статус заявки обновлён.")}><option value="new">Новая</option><option value="processing">В работе</option><option value="done">Выполнена</option><option value="closed">Закрыта</option></select>;
    if (resource === "partner-requests") return <div className="vandrouka-action-group"><button className="vandrouka-button is-secondary is-small" type="button" onClick={() => showRowDetails(row)}>JSON</button><select className="vandrouka-inline-select" value={String(row.status)} disabled={Boolean(busy)} onChange={(event) => mutate(`/api/admin/operations/partner-requests/${encodeURIComponent(id)}`, { status: event.target.value }, "Статус партнёрской заявки обновлён.")}><option value="new">Новая</option><option value="processing">В работе</option><option value="approved">Одобрена</option><option value="rejected">Отклонена</option><option value="closed">Закрыта</option></select></div>;
    if (resource === "catalog") {
      const archived = String(row.content_status ?? "") === "archived";
      return <div className="vandrouka-action-group"><button className="vandrouka-button is-primary is-small" type="button" onClick={() => setEditing(prepareEditingRow(resource, row))}>Изменить</button><button className={`vandrouka-button ${archived ? "is-secondary" : "is-danger-ghost"} is-small`} type="button" disabled={Boolean(busy)} onClick={() => mutate(`/api/admin/content/catalog/${encodeURIComponent(id)}`, archived ? { isActive: false, contentStatus: "draft" } : { isActive: false, contentStatus: "archived" }, archived ? "Место возвращено в черновики." : "Место отправлено в архив.")}>{archived ? "В черновик" : "В архив"}</button></div>;
    }
    if (editorFields[resource]) return <button className="vandrouka-button is-primary is-small" type="button" onClick={() => setEditing(prepareEditingRow(resource, row))}>Изменить</button>;
    return <button className="vandrouka-button is-secondary is-small" type="button" onClick={() => showRowDetails(row)}>JSON</button>;
  }

  function catalogCard(row: Row, index: number) {
    const id = String(row.id ?? "");
    const name = String(row.name ?? "Без названия");
    const category = categoryLabels[String(row.category ?? "")] ?? String(row.category ?? "Без категории");
    const city = String(row.city ?? "").trim();
    const region = String(row.region ?? "").trim();
    const address = String(row.address ?? "").trim();
    const location = [city, region].filter(Boolean).join(" · ") || address || "Местоположение не указано";
    const description = String(row.description ?? "").trim();
    const publication = String(row.content_status ?? "draft");
    const rag = String(row.rag_status ?? "").trim();
    const storedUnesco = String(row.unesco_status ?? "").trim();
    const tags = csvValues(row.theme_tags);
    const unesco = tags.includes(`unesco-${storedUnesco}`) ? storedUnesco : "";
    const image = Boolean(row.has_photo) && id ? catalogPhotoApiUrl(id) : "";

    const openEditor = () => {
      setCatalogPhotoFile(null);
      setEditing(prepareEditingRow(resource, row));
    };

    return <article
      key={id || `${page}-${index}`}
      className="vandrouka-catalog-card"
      tabIndex={0}
      aria-label={`Редактировать: ${name}`}
      onClick={openEditor}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openEditor();
        }
      }}
    >
      <div className="vandrouka-catalog-card-image">
        <div className="vandrouka-catalog-card-placeholder" aria-hidden="true"><span>Нет фото</span></div>
        {image && <img
          src={image}
          alt={name}
          loading="lazy"
          onError={(event) => { event.currentTarget.style.display = "none"; }}
        />}
        <span className="vandrouka-catalog-card-category">{category}</span>
      </div>
      <div className="vandrouka-catalog-card-body">
        <div className="vandrouka-catalog-card-title-row">
          <h2>{name}</h2>
          <div className="vandrouka-catalog-card-statuses">
            {rag && <span className={`vandrouka-status-pill ${statusTone(rag)}`}>RAG · {statusLabels[rag] ?? rag}</span>}
            <span className={`vandrouka-status-pill ${statusTone(publication)}`}>{statusLabels[publication] ?? publication}</span>
          </div>
        </div>
        <p className="vandrouka-catalog-card-location">{location}</p>
        <div className="vandrouka-catalog-card-tags">
          {unesco && unesco !== "none" && <span className="vandrouka-status-pill is-info">ЮНЕСКО · {unescoLabels[unesco] ?? unesco}</span>}
        </div>
        {description && <p className="vandrouka-catalog-card-description">{description}</p>}
        <div className="vandrouka-catalog-card-actions" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          {actions(row)}
        </div>
      </div>
    </article>;
  }

  const isNew = Boolean(editing?._new);
  const activeEditorFields = editing ? (editorFields[resource] ?? []).filter((field) => !(isNew && field.hideOnCreate)) : [];

  return <main className="vandrouka-admin-page">
    <header className="vandrouka-admin-heading">
      <div><h1>{meta.title}</h1><p>{meta.description}</p></div>
      <div className="vandrouka-admin-heading-actions">
        {resource === "news" && <button className="vandrouka-button is-primary" type="button" onClick={() => setEditing({ _new: true, tag: "", title: "", summary: "", image: "", position: 0, is_published: true })}>Добавить новость</button>}
        {resource === "catalog" && <button className="vandrouka-button is-primary" type="button" onClick={() => {
          setCatalogPhotoFile(null);
          setEditing({
            _new: true,
            name: "", name_ru: "", name_be: "", name_en: "", name_zh: "",
            description: "", description_ru: "", description_be: "", description_en: "", description_zh: "",
            locale_fallbacks: ["en", "be", "zh"], category: "culture", source_category: "",
            theme_tags: ["sightseeing"], aliases: "", unesco_status: "none", protected_area_tags: [], alesya_enabled: true,
            city: "", region: "", address: "", geocoding_source: "", lat: "", lng: "",
            rating: 0, rating_source_url: "", rating_scale: "", rating_count: "", rating_verified_at: "",
            price: "", entry_fee: "", entry_fee_source_url: "", entry_fee_source_reference: "", entry_fee_verified_at: "",
            duration: "", duration_minutes: "", duration_max_minutes: "", duration_min_input: "", duration_max_input: "", duration_unit_input: "minutes", entry_fee_usd: "", entry_fee_eur: "", entry_fee_cny: "", duration_source: "", duration_verified_at: "",
            working_hours: "", working_hours_source_url: "", working_hours_source_reference: "", working_hours_verified_at: "",
            source_reference: "admin-manual", source_url: "", source_fetched_at: "", source_verified_at: "", last_verified_at: "", stale_after: "",
            photo_source_url: "", photo_attribution: "", photo_license_code: "", photo_license_url: "", photo_verified_at: "", photo_approved: false,
            content_status: "draft",
          });
        }}>Добавить место</button>}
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
        <div><strong>Фильтры каталога</strong><span>Фильтруйте карточки по основным признакам. По названию используйте поиск выше.</span></div>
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
    {loading && !error && <p className="vandrouka-loading" role="status">Обновляем данные…</p>}
    {(resource === "members" || resource === "friends") && <AdminRelationshipGroups key={resource} resource={resource} search={submitted} />}
    {result && !loading && <>
      {resource === "catalog"
        ? <div className="vandrouka-catalog-card-grid">{result.rows.map((row, index) => catalogCard(row, index))}{result.rows.length === 0 && <p className="vandrouka-empty">Записей нет</p>}</div>
        : <div className="vandrouka-table-wrap"><table><thead><tr>{columns.map((column) => <th key={column}>{columnLabels[column] ?? column.replaceAll("_", " ")}</th>)}<th className="vandrouka-actions-column">Действия</th></tr></thead><tbody>{result.rows.map((row, index) => <tr key={String(row.id ?? row.trip_id ?? `${page}-${index}`)}>{columns.map((column) => <td key={column} title={typeof row[column] === "string" ? String(row[column]) : undefined}>{renderCell(column, row[column], resource)}</td>)}<td className="vandrouka-row-action">{actions(row)}</td></tr>)}</tbody></table>{result.rows.length === 0 && <p className="vandrouka-empty">Записей нет</p>}</div>}
      <footer className="vandrouka-pagination"><span>Всего: {result.total}</span><button className="vandrouka-button is-secondary is-small" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Назад</button><span>{page} / {pages}</span><button className="vandrouka-button is-secondary is-small" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Вперёд</button></footer>
    </>}

    {details && <DetailsPanel title={details.title} data={details.data} onClose={() => setDetails(null)} />}
    {editing && <div className="vandrouka-drawer-backdrop" onMouseDown={() => { setEditing(null); setCatalogPhotoFile(null); }}><aside className="vandrouka-drawer vandrouka-editor" onMouseDown={(event) => event.stopPropagation()}>
      <header><div><h2>{isNew ? (resource === "catalog" ? "Новое место" : resource === "news" ? "Новая новость" : "Добавить запись") : "Изменить запись"}</h2><p>{resource === "catalog" ? "Заполните карточку по разделам. Технические поля и источники не показываются посетителю сайта." : meta.title}</p></div><button className="vandrouka-button is-secondary" type="button" onClick={() => { setEditing(null); setCatalogPhotoFile(null); }}>Закрыть</button></header>
      <form onSubmit={(event) => {
        event.preventDefault();
        void saveEditor();
      }}>
        {Boolean(editing._corruptedName) && <div className="vandrouka-editor-warning">Имя в этой старой записи было повреждено кодировкой. Введите корректное имя и сохраните запись. При следующем входе через Google имя также восстановится автоматически.</div>}
        {isNew && resource === "catalog" && <div className="vandrouka-editor-info">Сначала сохраните карточку как черновик. После проверки данных её можно перевести в публикацию.</div>}
        {isNew && resource === "catalog" && <section className="vandrouka-catalog-photo-upload">
          <div className="vandrouka-editor-section-heading">
            <h3>Фото карточки</h3>
            <p>Можно сразу выбрать своё изображение. Оно загрузится после создания черновика. JPG, PNG или WebP, до 15 МБ.</p>
          </div>
          <label className="vandrouka-catalog-photo-upload-control">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                setCatalogPhotoFile(event.target.files?.[0] ?? null);
                event.currentTarget.value = "";
              }}
            />
            <span>{catalogPhotoFile ? "Выбрать другое фото" : "Выбрать фото"}</span>
          </label>
          {catalogPhotoFile && <div className="vandrouka-catalog-photo-upload-preview">
            {catalogPhotoPreview && <img src={catalogPhotoPreview} alt="Предпросмотр выбранного фото" />}
            <div><strong>{catalogPhotoFile.name}</strong><small>{Math.max(1, Math.round(catalogPhotoFile.size / 1024))} КБ</small><button type="button" className="vandrouka-button is-secondary is-small" onClick={() => setCatalogPhotoFile(null)}>Убрать фото</button></div>
          </div>}
        </section>}
        {resource === "users" ? <div className="vandrouka-user-editor-flat">
          {activeEditorFields.map((field) => <EditorFieldControl key={field.key} field={field} editing={editing} setEditing={setEditing} />)}
        </div> : <div className="vandrouka-editor-sections">{(editorSections[resource] ?? [{ key: "main", title: "Данные" }]).map((section) => {
          const fields = activeEditorFields.filter((field) => field.section === section.key);
          if (fields.length === 0) return null;
          return <section className="vandrouka-editor-section" key={section.key}>
            <div className="vandrouka-editor-section-heading"><h3>{section.title}</h3>{section.description && <p>{section.description}</p>}</div>
            <div className="vandrouka-editor-grid">{fields.map((field) => <EditorFieldControl key={field.key} field={field} editing={editing} setEditing={setEditing} />)}</div>
          </section>;
        })}</div>}
        <div className="vandrouka-editor-actions"><button className="vandrouka-button is-secondary" type="button" onClick={() => { setEditing(null); setCatalogPhotoFile(null); }}>Отмена</button><button className="vandrouka-button is-primary" type="submit" disabled={Boolean(busy)}>{busy ? "Сохраняем…" : isNew ? "Сохранить черновик" : "Сохранить изменения"}</button></div>
      </form>
      {resource === "catalog" && !isNew && editing.id && <CatalogCurrentPhoto row={editing} />}
    </aside></div>}
    {toast && <div className="vandrouka-admin-toast" role="alert" aria-live="assertive">
      <span>{toast.message}</span>
      <button type="button" onClick={() => setToast(null)} aria-label="Закрыть уведомление">×</button>
    </div>}
  </main>;
}
