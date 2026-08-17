"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@payloadcms/ui";

const resources: Record<string, { title: string; description: string }> = {
  users: { title: "Пользователи", description: "Живые аккаунты без паролей, токенов и закрытых security-полей." },
  trips: { title: "Поездки", description: "Редактирование основных данных и полная карточка маршрута, бюджета, календаря, задач и участников." },
  messages: { title: "Сообщения", description: "Личные данные. Доступ только администраторам и модераторам; удаление мягкое." },
  members: { title: "Участники поездок", description: "Роли и статусы участников." },
  invites: { title: "Приглашения", description: "Приглашения в поездки." },
  friends: { title: "Друзья", description: "Связи пользователей без приватных профилей." },
  "escort-requests": { title: "Заявки сопровождения", description: "Заявки и их рабочие статусы." },
  "partner-requests": { title: "Заявки партнёров", description: "Заявки на добавление объектов в каталог и мероприятий в календарь." },
  "billing-payments": { title: "Платежи", description: "Журнал платежей: тариф, способ, сумма, статус и связанный пользователь или поездка." },
  "billing-subscriptions": { title: "Подписки", description: "Активные и завершённые подписки пользователей и групп." },
  news: { title: "Новости", description: "Публикации из авторитетной таблицы news_articles." },
  catalog: { title: "Каталог мест", description: "Канонические туристические места Беларуси. Изменение запускает обновление RAG." },
  "rag-health": { title: "Состояние RAG", description: "Количество индексных фрагментов; embeddings и исходный текст скрыты." },
  audit: { title: "Журнал действий", description: "Доступен только суперадминистратору." },
};

const resourceRoles: Record<string, string[]> = {
  users: ["superadmin", "admin"], trips: ["superadmin", "admin"],
  messages: ["superadmin", "admin", "moderator"], members: ["superadmin", "admin"],
  invites: ["superadmin", "admin"], friends: ["superadmin", "admin"],
  "escort-requests": ["superadmin", "admin"], "partner-requests": ["superadmin", "admin", "content-manager"],
  "billing-payments": ["superadmin", "admin"], "billing-subscriptions": ["superadmin", "admin"], news: ["superadmin", "admin", "content-manager"],
  catalog: ["superadmin", "admin", "content-manager"],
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
  request_type: "Тип заявки", object_name: "Объект", object_category: "Категория объекта", address: "Адрес",
  event_name: "Мероприятие", event_datetime: "Дата и время", venue: "Место проведения", event_category: "Категория мероприятия",
  participation_cost: "Стоимость участия", contact_name: "Контактное лицо", phone: "Телефон", official_url: "Официальная ссылка",
  photo_url: "Фото",
  tag: "Тег", summary: "Описание", image: "Изображение", published_at: "Опубликовано",
  is_published: "Показывается", position: "Позиция", name_en: "Название EN", city: "Город",
  region: "Область", rating: "Рейтинг", price: "Цена", entry_fee: "Вход, BYN", duration: "Длительность",
  lat: "Широта", lng: "Долгота", is_active: "Активно", has_photo: "Есть фото", source: "Источник",
  chunks: "Фрагменты", last_updated: "Последнее обновление", admin_email: "Администратор",
  admin_role: "Роль администратора", action: "Действие", resource: "Раздел", resource_id: "ID записи",
  description: "Описание", settings_json: "Настройки", owner_id: "ID владельца", owner_name: "Имя владельца",
  stops: "Точки", legs: "Переезды", categories: "Категории", limit_amount: "Лимит", spent_amount: "Потрачено",
  calendar: "Календарь", locations: "Места", invites: "Приглашения",
  target_kind: "Назначение", plan_tier: "Тариф", billing_period: "Период", payment_method: "Способ оплаты",
  provider: "Провайдер", paid_at: "Оплачено", refunded_at: "Возвращено", subject_kind: "Тип подписки",
  tier: "Тариф", current_period_start: "Начало периода", current_period_end: "Окончание периода", auto_renew: "Автопродление",
  source_payment_id: "Платёж-основание", cancelled_at: "Отменено",
};

const sectionLabels: Record<string, string> = {
  trip: "Поездка", members: "Участники", route: "Маршрут", budget: "Бюджет",
  calendar: "Календарь", tasks: "Задачи", invites: "Приглашения", locations: "Места",
};

type Row = Record<string, unknown>;
type Result = { rows: Row[]; total: number; page: number; limit: number };

function looksLikeCorruptedText(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const text = value.trim();
  return text.length >= 3 && /^\?+(?:\s+\?+)*$/.test(text);
}

function prepareEditingRow(resource: string, row: Row): Row {
  if (resource !== "users" || !looksLikeCorruptedText(row.name)) return { ...row };
  return { ...row, name: "", _corruptedName: true };
}

const editorFields: Record<string, Array<{ key: string; label: string; type?: string; options?: Array<{ label: string; value: string }> }>> = {
  users: [
    { key: "name", label: "Имя" },
    { key: "is_verified", label: "Email подтверждён", type: "checkbox" },
    { key: "profile_complete", label: "Профиль заполнен", type: "checkbox" },
    { key: "onboarding_step", label: "Шаг онбординга", type: "number" },
  ],
  trips: [
    { key: "name", label: "Название" },
    { key: "start_date", label: "Дата начала", type: "date" },
    { key: "end_date", label: "Дата окончания", type: "date" },
    { key: "total_budget", label: "Бюджет", type: "number" },
    { key: "currency", label: "Валюта", type: "select", options: [
      { label: "BYN", value: "BYN" }, { label: "RUB", value: "RUB" },
      { label: "USD", value: "USD" }, { label: "EUR", value: "EUR" },
    ] },
    { key: "workspace_mode", label: "Тип поездки", type: "select", options: [
      { label: "Личная", value: "solo" }, { label: "Групповая", value: "group" },
    ] },
  ],
  news: [
    { key: "tag", label: "Тег" }, { key: "title", label: "Заголовок" },
    { key: "summary", label: "Краткое описание" }, { key: "image", label: "URL изображения" },
    { key: "position", label: "Позиция", type: "number" }, { key: "is_published", label: "Опубликовано", type: "checkbox" },
  ],
  catalog: [
    { key: "name", label: "Название" }, { key: "name_en", label: "Название EN" },
    { key: "description", label: "Описание" }, { key: "category", label: "Категория", type: "select", options: [
      { label: "Культура", value: "culture" }, { label: "Еда", value: "food" },
      { label: "Природа", value: "nature" }, { label: "Развлечения", value: "entertainment" },
    ] },
    { key: "city", label: "Город" }, { key: "region", label: "Область" },
    { key: "rating", label: "Рейтинг", type: "number" }, { key: "price", label: "Цена (текст)" },
    { key: "entry_fee", label: "Вход, BYN", type: "number" }, { key: "duration", label: "Длительность" },
    { key: "image", label: "URL изображения" },
    { key: "lat", label: "Широта", type: "number" }, { key: "lng", label: "Долгота", type: "number" },
    { key: "is_active", label: "Активно", type: "checkbox" },
  ],
};

function render(value: unknown) {
  if (value == null) return "—";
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

function localizeDetails(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(localizeDetails);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Row).map(([key, item]) => [
    columnLabels[key] ?? key.replaceAll("_", " "),
    localizeDetails(item),
  ]));
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return render(value);
  return value;
}

function patchBody(resource: string, row: Row) {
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
  return {
    name: row.name, nameEn: row.name_en || null, description: row.description,
    category: row.category, city: row.city || null, region: row.region || null,
    rating: Number(row.rating), price: row.price, entryFee: row.entry_fee === "" ? null : Number(row.entry_fee),
    duration: row.duration, image: row.image, lat: Number(row.lat), lng: Number(row.lng), isActive: Boolean(row.is_active),
  };
}

function DetailsPanel({ title, data, onClose }: { title: string; data: unknown; onClose: () => void }) {
  return <div className="vandrouka-drawer-backdrop" onMouseDown={onClose}><aside className="vandrouka-drawer" onMouseDown={(event) => event.stopPropagation()}>
    <header><h2>{title}</h2><button type="button" onClick={onClose}>Закрыть</button></header>
    {data && typeof data === "object" && Object.entries(data as Row).map(([section, value]) => <section key={section}>
      <h3>{sectionLabels[section] ?? section.replaceAll("_", " ")}</h3>
      <pre>{JSON.stringify(localizeDetails(value), null, 2)}</pre>
    </section>)}
  </aside></div>;
}

export default function ResourceBrowser() {
  const { user } = useAuth();
  const role = String((user as { role?: string } | null)?.role ?? "");
  const params = useSearchParams();
  const candidate = params.get("resource") ?? "users";
  const resource = resources[candidate] ? candidate : "users";
  const meta = resources[resource];
  const visibleResources = Object.entries(resources).filter(([slug]) => resourceRoles[slug]?.includes(role));
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRagId, setPendingRagId] = useState("");
  const [busy, setBusy] = useState("");
  const [details, setDetails] = useState<unknown>(null);
  const [editing, setEditing] = useState<Row | null>(null);

  useEffect(() => { setPage(1); setSubmitted(""); setQuery(""); setResult(null); setEditing(null); }, [resource]);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`/api/admin/resources/${resource}?page=${page}&limit=50&q=${encodeURIComponent(submitted)}`, { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error((await response.json()).error ?? "Ошибка загрузки"); return response.json(); })
      .then(setResult).catch((caught) => { if (caught.name !== "AbortError") setError(caught.message); });
    return () => controller.abort();
  }, [resource, page, submitted, reload]);

  const columns = useMemo(() => result?.rows[0] ? Object.keys(result.rows[0]).filter((key) => key !== "description") : [], [result]);
  const pages = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1;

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
      setDetails(payload);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Ошибка"); }
    finally { setBusy(""); }
  }

  function actions(row: Row) {
    const id = String(row.id ?? "");
    if (resource === "trips") return <><button type="button" disabled={busy === id} onClick={() => openTrip(id)}>Открыть всё</button><button type="button" onClick={() => setEditing({
      ...row,
      start_date: String(row.start_date ?? "").slice(0, 10),
      end_date: String(row.end_date ?? "").slice(0, 10),
    })}>Изменить</button></>;
    if (resource === "messages") return <button type="button" disabled={Boolean(busy)} onClick={() => mutate(`/api/admin/moderation/messages/${encodeURIComponent(id)}`, { isDeleted: !row.is_deleted }, row.is_deleted ? "Сообщение восстановлено." : "Сообщение скрыто.")}>{row.is_deleted ? "Восстановить" : "Скрыть"}</button>;
    if (resource === "escort-requests") return <select value={String(row.status)} disabled={Boolean(busy)} onChange={(event) => mutate(`/api/admin/operations/escort-requests/${encodeURIComponent(id)}`, { status: event.target.value }, "Статус заявки обновлён.")}><option value="new">Новая</option><option value="processing">В работе</option><option value="done">Выполнена</option><option value="closed">Закрыта</option></select>;
    if (resource === "partner-requests") return <select value={String(row.status)} disabled={Boolean(busy)} onChange={(event) => mutate(`/api/admin/operations/partner-requests/${encodeURIComponent(id)}`, { status: event.target.value }, "Статус партнёрской заявки обновлён.")}><option value="new">Новая</option><option value="processing">В работе</option><option value="approved">Одобрена</option><option value="rejected">Отклонена</option><option value="closed">Закрыта</option></select>;
    if (resource === "catalog") return <><button type="button" onClick={() => setEditing(prepareEditingRow(resource, row))}>Изменить</button><button type="button" disabled={Boolean(busy)} onClick={() => mutate(`/api/admin/content/catalog/${encodeURIComponent(id)}`, row.is_active ? { isActive: false, contentStatus: "archived" } : { isActive: true, contentStatus: "draft" }, row.is_active ? "Место отправлено в архив." : "Место восстановлено как черновик.")}>{row.is_active ? "Архивировать" : "Восстановить"}</button></>;
    if (editorFields[resource]) return <button type="button" onClick={() => setEditing(prepareEditingRow(resource, row))}>Изменить</button>;
    return null;
  }

  return <main className="vandrouka-admin-page"><header className="vandrouka-admin-heading"><div><h1>{meta.title}</h1><p>{meta.description}</p></div><div>{resource === "news" && <button type="button" onClick={() => setEditing({ _new: true, tag: "", title: "", summary: "", image: "", position: 0, is_published: true })}>Добавить новость</button>}{resource === "catalog" && <button type="button" onClick={() => setEditing({ _new: true, name: "", name_en: "", description: "", category: "culture", city: "", region: "", rating: 0, price: "", entry_fee: "", duration: "", image: "", lat: "", lng: "", is_active: false })}>Добавить место</button>}<a className="vandrouka-export" href={`/api/admin/resources/${resource}?format=csv&limit=5000&q=${encodeURIComponent(submitted)}`}>Экспорт CSV</a></div></header>
    <nav className="vandrouka-resource-tabs">{visibleResources.map(([slug, item]) => <a className={slug === resource ? "is-active" : ""} key={slug} href={`/admin/data?resource=${slug}`}>{item.title}</a>)}</nav>
    <form className="vandrouka-search" onSubmit={(event) => { event.preventDefault(); setPage(1); setSubmitted(query.trim()); }}><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск" /><button type="submit">Найти</button></form>
    {error && <div className="vandrouka-admin-error">{error}</div>}{notice && <div className="vandrouka-admin-notice">{notice}{pendingRagId && <button type="button" disabled={busy === "rag"} onClick={retryRag}>Повторить обновление RAG</button>}</div>}
    {!result && !error && <p>Загрузка…</p>}
    {result && <><div className="vandrouka-table-wrap"><table><thead><tr>{columns.map((column) => <th key={column}>{columnLabels[column] ?? column.replaceAll("_", " ")}</th>)}{result.rows.some((row) => actions(row)) && <th>Действие</th>}</tr></thead><tbody>{result.rows.map((row, index) => <tr key={String(row.id ?? `${page}-${index}`)}>{columns.map((column) => <td key={column} title={String(row[column] ?? "")}>{render(row[column])}</td>)}{actions(row) && <td className="vandrouka-row-action">{actions(row)}</td>}</tr>)}</tbody></table>{result.rows.length === 0 && <p className="vandrouka-empty">Записей нет</p>}</div>
      <footer className="vandrouka-pagination"><span>Всего: {result.total}</span><button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Назад</button><span>{page} / {pages}</span><button disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Вперёд</button></footer></>}
    {details != null && <DetailsPanel title="Полная карточка поездки" data={details} onClose={() => setDetails(null)} />}
    {editing && <div className="vandrouka-drawer-backdrop" onMouseDown={() => setEditing(null)}><aside className="vandrouka-drawer vandrouka-editor" onMouseDown={(event) => event.stopPropagation()}><header><h2>{editing._new ? "Добавить запись" : "Изменить запись"}</h2><button type="button" onClick={() => setEditing(null)}>Закрыть</button></header><form onSubmit={(event) => { event.preventDefault(); const id = String(editing.id); const isNew = Boolean(editing._new); const path = resource === "news" ? (isNew ? "/api/admin/content/news" : `/api/admin/content/news/${encodeURIComponent(id)}`) : resource === "catalog" ? (isNew ? "/api/admin/content/catalog" : `/api/admin/content/catalog/${encodeURIComponent(id)}`) : `/api/admin/operations/${resource}/${encodeURIComponent(id)}`; const success = resource === "catalog" ? "Место сохранено." : resource === "news" ? "Новость сохранена." : resource === "users" ? "Пользователь сохранён." : "Поездка сохранена."; void mutate(path, patchBody(resource, editing), success, isNew ? "POST" : "PATCH"); }}>{Boolean(editing._corruptedName) && <div className="vandrouka-editor-warning">Имя в этой старой записи было повреждено кодировкой. Введите корректное имя и сохраните запись. При следующем входе через Google имя также восстановится автоматически.</div>}{editorFields[resource].map((field) => <label key={field.key}>{field.type === "checkbox" ? <><input type="checkbox" checked={Boolean(editing[field.key])} onChange={(event) => setEditing({ ...editing, [field.key]: event.target.checked })} /> {field.label}</> : field.type === "select" ? <>{field.label}<select value={String(editing[field.key] ?? "")} onChange={(event) => setEditing({ ...editing, [field.key]: event.target.value })}><option value="" disabled>Выберите значение</option>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></> : <>{field.label}<input type={field.type ?? "text"} step={field.type === "number" ? "any" : undefined} value={String(editing[field.key] ?? "")} onChange={(event) => setEditing({ ...editing, [field.key]: event.target.value })} /></>}</label>)}<button type="submit" disabled={Boolean(busy)}>Сохранить</button></form></aside></div>}
  </main>;
}
