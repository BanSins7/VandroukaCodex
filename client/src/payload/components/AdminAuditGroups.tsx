"use client";

import { useEffect, useRef, useState } from "react";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import { createPortal } from "react-dom";
import { AdminToast, useAdminToast } from "./AdminToast";

type AdminGroup = { id: string; title: string; subtitle: string; count: number; last_action_at: string };
type AuditEvent = { id: string; admin_email: string; action: string; resource: string; resource_id: string; before_json: Record<string, unknown> | null; after_json: Record<string, unknown> | null; created_at: string };
type Page<T> = { rows: T[]; total: number; page: number; limit: number };

const actions: Record<string, string> = {
  "trip.update": "Изменил поездку", "trip.organizer.transfer": "Передал роль организатора",
  "user.update": "Изменил профиль пользователя", "news.update": "Изменил новость", "news.create": "Создал новость",
  "catalog.update": "Изменил карточку места", "catalog.create": "Добавил место в каталог",
  "catalog.photo.upload": "Загрузил фотографию места", "catalog.photo.rollback": "Восстановил фотографию места",
  "catalog.rag-reindex": "Запустил обновление данных Алеси", "message.hide": "Скрыл сообщение",
  "message.restore": "Восстановил сообщение", "escort.status": "Изменил статус заявки",
  "curator.update": "Изменил куратора поездки", "curator.assign": "Назначил куратора поездки",
  "curator.revoke": "Отозвал куратора поездки", "media.upload": "Загрузил файл",
};
const sections: Record<string, string> = {
  users: "пользователя", trips: "поездки", members: "участников поездки",
  location_catalog: "места", catalog: "места", news_articles: "новости",
  messages: "сообщения", escort_requests: "заявки сопровождения",
};
const fields: Record<string, string> = {
  name: "Название / имя", title: "Заголовок", description: "Описание",
  start_date: "Дата начала", end_date: "Дата окончания", workspace_mode: "Тип поездки",
  total_budget: "Бюджет", currency: "Валюта", content_status: "Статус публикации",
  is_active: "Активность", is_verified: "Подтверждение email", is_deleted: "Скрытие сообщения",
  status: "Статус", owner_id: "Владелец поездки", organizer_id: "Организатор",
  tag: "Тег", summary: "Краткое описание", position: "Позиция", is_published: "Публикация",
  city: "Город", region: "Область", address: "Адрес", rating: "Рейтинг",
  role: "Роль", alesya_enabled: "Участие в Алесе",
};
function printable(value: unknown): string {
  if (value == null || value === "") return "не указано";
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  if (typeof value === "object") return "изменены данные";
  const text = String(value);
  return text.length > 75 ? `${text.slice(0, 75)}…` : text;
}
function details(event: AuditEvent): string[] {
  const before = event.before_json ?? {};
  const after = event.after_json ?? {};
  const updates = Object.entries(fields).filter(([key]) =>
    Object.prototype.hasOwnProperty.call(after, key) && JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  return updates.slice(0, 5).map(([key, label]) => `${label}: ${printable(before[key])} → ${printable(after[key])}`);
}
function dateTime(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
}
export default function AdminAuditGroups({ search }: { search: string }) {
  const [page, setPage] = useState(1);
  const [groups, setGroups] = useState<Page<AdminGroup> | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [childPage, setChildPage] = useState(1);
  const [events, setEvents] = useState<Page<AuditEvent> | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingChild, setLoadingChild] = useState(false);
  const [json, setJson] = useState<AuditEvent | null>(null);
  const jsonDrawerRef = useRef<HTMLElement>(null);
  useAccessibleOverlay({ open: Boolean(json), containerRef: jsonDrawerRef, onClose: () => setJson(null) });
  const { toast, showToast, dismissToast } = useAdminToast();

  useEffect(() => { setPage(1); setExpanded(null); setEvents(null); }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), q: search });
    void fetch(`/api/admin/resources/grouped/audit?${qs}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Не удалось загрузить журнал"); if (!controller.signal.aborted) setGroups(body); })
      .catch((error) => { if (!controller.signal.aborted) showToast(error instanceof Error ? error.message : "Ошибка журнала"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, page]);
  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    setLoadingChild(true);
    const qs = new URLSearchParams({ id: expanded, page: String(childPage), q: search });
    void fetch(`/api/admin/resources/grouped/audit?${qs}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "Не удалось загрузить действия"); if (!controller.signal.aborted) setEvents(body); })
      .catch((error) => { if (!controller.signal.aborted) showToast(error instanceof Error ? error.message : "Ошибка списка"); })
      .finally(() => { if (!controller.signal.aborted) setLoadingChild(false); });
    return () => controller.abort();
  }, [search, expanded, childPage]);
  function toggle(id: string) { setExpanded(expanded === id ? null : id); setChildPage(1); setEvents(null); }
  const totalPages = groups ? Math.max(1, Math.ceil(groups.total / groups.limit)) : 1;
  const eventPages = events ? Math.max(1, Math.ceil(events.total / events.limit)) : 1;
  return <section className="vandrouka-relationship-groups vandrouka-audit-groups" aria-label="Журнал действий по администраторам">
    <AdminToast toast={toast} onClose={dismissToast} />
    <div className="vandrouka-relationship-summary"><strong>Администраторов: {groups?.total ?? "—"}</strong><small>Откройте администратора, чтобы увидеть, что именно он изменял.</small></div>
    {loading && <p role="status">Загружаем журнал…</p>}
    {!loading && groups?.rows.length === 0 && <p className="vandrouka-empty">Действий пока нет.</p>}
    {!loading && groups?.rows.map((group) => <article key={group.id} className="vandrouka-relationship-group">
      <button type="button" className="vandrouka-relationship-trigger" aria-expanded={expanded === group.id}
        aria-controls={`vandrouka-audit-${group.id}`} onClick={() => toggle(group.id)}>
        <span className={`vandrouka-relationship-arrow ${expanded === group.id ? "is-open" : ""}`} aria-hidden="true">›</span>
        <span className="vandrouka-relationship-headline"><strong>{group.title || "Администратор без email"}</strong><small>{group.subtitle === "superadmin" ? "Суперадминистратор" : "Администратор"} · Последнее действие: {dateTime(group.last_action_at)}</small></span>
        <span className="vandrouka-relationship-count">{group.count} действий</span>
      </button>
      {expanded === group.id && <div className="vandrouka-relationship-content" id={`vandrouka-audit-${group.id}`}>
        {loadingChild && <p role="status">Загрузка действий…</p>}
        {!loadingChild && events?.rows.map((event) => {
          const changes = details(event);
          return <div className="vandrouka-audit-event" key={event.id}>
            <div><strong>{actions[event.action] ?? `Действие: ${event.action}`}</strong><small>{dateTime(event.created_at)} · {sections[event.resource] ?? event.resource} · Запись {event.resource_id || "—"}</small>
              {changes.length > 0 && <ul>{changes.map((line) => <li key={line}>{line}</li>)}</ul>}
              {changes.length === 0 && <p>Операция выполнена; подробности доступны в JSON.</p>}
            </div>
            <button className="vandrouka-button is-secondary is-small" type="button" onClick={() => setJson(event)}>JSON</button>
          </div>;
        })}
        {!loadingChild && events && <footer className="vandrouka-pagination"><span>Действий: {events.total}</span>
          <button type="button" className="vandrouka-button is-secondary is-small" disabled={childPage <= 1} onClick={() => setChildPage((value) => value - 1)}>Назад</button>
          <span>{childPage} / {eventPages}</span>
          <button type="button" className="vandrouka-button is-secondary is-small" disabled={childPage >= eventPages} onClick={() => setChildPage((value) => value + 1)}>Вперёд</button>
        </footer>}
      </div>}
    </article>)}
    {!loading && groups && <footer className="vandrouka-pagination"><span>Всего: {groups.total}</span>
      <button type="button" className="vandrouka-button is-secondary is-small" disabled={page <= 1} onClick={() => { setPage((value) => value - 1); setExpanded(null); }}>Назад</button>
      <span>{page} / {totalPages}</span>
      <button type="button" className="vandrouka-button is-secondary is-small" disabled={page >= totalPages} onClick={() => { setPage((value) => value + 1); setExpanded(null); }}>Вперёд</button>
    </footer>}
    {json && typeof document !== "undefined" && createPortal(<div className="vandrouka-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setJson(null); }}><aside ref={jsonDrawerRef} tabIndex={-1} className="vandrouka-drawer" role="dialog" aria-modal="true" aria-label="Подробности действия" onMouseDown={(event) => event.stopPropagation()}>
      <header><h2>Подробности изменения</h2><button type="button" className="vandrouka-button is-secondary" onClick={() => setJson(null)}>Закрыть</button></header>
      <section><pre>{JSON.stringify(json, null, 2)}</pre></section>
    </aside></div>, document.body)}
  </section>;
}
