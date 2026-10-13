"use client";

import { useEffect, useRef, useState } from "react";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import { createPortal } from "react-dom";
import { AdminToast, useAdminToast } from "./AdminToast";

type TripGroup = { id: string; title: string; count: number; last_message_at: string | null };
type Message = {
  id: string;
  trip_id: string;
  author: string;
  author_email: string | null;
  text: string;
  type: string;
  is_deleted: boolean;
  created_at: string;
  edited_at: string | null;
};
type PageResult<T> = { rows: T[]; total: number; page: number; limit: number };

function datetime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
}

const messageType: Record<string, string> = { user: "Участник", system: "Системное", poll: "Опрос", ai: "Алеся" };

export default function AdminMessageGroups({ search }: { search: string }) {
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [groups, setGroups] = useState<PageResult<TripGroup> | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [childPages, setChildPages] = useState<Record<string, number>>({});
  const [messages, setMessages] = useState<Record<string, PageResult<Message>>>({});
  const [loading, setLoading] = useState(false);
  const [loadingChild, setLoadingChild] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [selectedJson, setSelectedJson] = useState<Message | null>(null);
  const jsonDrawerRef = useRef<HTMLElement>(null);
  useAccessibleOverlay({ open: Boolean(selectedJson), containerRef: jsonDrawerRef, onClose: () => setSelectedJson(null) });
  const [notice, setNotice] = useState("");
  const { toast, showToast, dismissToast } = useAdminToast();

  useEffect(() => {
    setPage(1);
    setExpanded(null);
    setChildPages({});
    setMessages({});
    setGroups(null);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const query = new URLSearchParams({ q: search, page: String(page) });
    void fetch(`/api/admin/resources/grouped/messages?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Не удалось загрузить поездки");
        if (!controller.signal.aborted) setGroups(result as PageResult<TripGroup>);
      })
      .catch((error) => { if (!controller.signal.aborted) showToast(error instanceof Error ? error.message : "Ошибка загрузки"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, page, refresh]);

  // Abort stale child requests on expansion, page or search changes. Do not fetch all chat history.
  const childPage = expanded ? childPages[expanded] ?? 1 : 1;
  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    setLoadingChild(true);
    const query = new URLSearchParams({ id: expanded, q: search, page: String(childPage) });
    void fetch(`/api/admin/resources/grouped/messages?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Не удалось загрузить сообщения");
        if (!controller.signal.aborted) setMessages((previous) => ({ ...previous, [expanded]: result as PageResult<Message> }));
      })
      .catch((error) => { if (!controller.signal.aborted) showToast(error instanceof Error ? error.message : "Ошибка загрузки сообщений"); })
      .finally(() => { if (!controller.signal.aborted) setLoadingChild(false); });
    return () => controller.abort();
  }, [expanded, childPage, search, refresh]);

  async function moderate(message: Message) {
    setBusyMessage(message.id);
    setNotice("");
    try {
      const response = await fetch(`/api/admin/moderation/messages/${encodeURIComponent(message.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDeleted: !message.is_deleted }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Не удалось изменить сообщение");
      setNotice(message.is_deleted ? "Сообщение восстановлено." : "Сообщение скрыто.");
      // Re-fetch the open group rather than trusting stale client-side moderation state.
      setRefresh((value) => value + 1);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Ошибка модерации");
    } finally {
      setBusyMessage(null);
    }
  }

  const groupPages = groups ? Math.max(1, Math.ceil(groups.total / groups.limit)) : 1;
  const current = expanded ? messages[expanded] : null;
  const currentPages = current ? Math.max(1, Math.ceil(current.total / current.limit)) : 1;
  const switchTripPage = (nextPage: number) => {
    setPage(nextPage);
    setExpanded(null);
    setMessages({});
    setChildPages({});
  };

  return <section className="vandrouka-relationship-groups vandrouka-message-groups" aria-label="Сообщения по поездкам">
    <div className="vandrouka-relationship-summary">
      <span>Поездок с сообщениями: <strong>{groups?.total ?? "—"}</strong></span>
      <small>Откройте поездку стрелкой, чтобы просмотреть сообщения. Сначала новые.</small>
    </div>
    <AdminToast toast={toast} onClose={dismissToast} />
    {notice && <div className="vandrouka-admin-notice" role="status">{notice}</div>}
    {loading && <p role="status">Загружаем поездки…</p>}
    {!loading && groups?.rows.length === 0 && <p className="vandrouka-empty">По этому запросу сообщений не найдено.</p>}
    {!loading && groups?.rows.map((trip) => <article className="vandrouka-relationship-group" key={trip.id}>
      <button type="button" className="vandrouka-relationship-trigger" onClick={() => setExpanded((id) => id === trip.id ? null : trip.id)}
        aria-expanded={expanded === trip.id} aria-controls={`vandrouka-messages-${trip.id}`}>
        <span className={`vandrouka-relationship-arrow ${expanded === trip.id ? "is-open" : ""}`} aria-hidden="true">›</span>
        <span className="vandrouka-relationship-headline"><strong title={trip.title}>{trip.title || "Без названия"}</strong><small>Последнее сообщение: {datetime(trip.last_message_at)}</small></span>
        <span className="vandrouka-relationship-count">{trip.count} сообщ.</span>
      </button>
      {expanded === trip.id && <div id={`vandrouka-messages-${trip.id}`} className="vandrouka-relationship-content vandrouka-message-list">
        {loadingChild && <p role="status">Загружаем сообщения…</p>}
        {!loadingChild && current?.rows.length === 0 && <p className="vandrouka-empty">Сообщений не найдено.</p>}
        {!loadingChild && current?.rows.map((message) => <div key={message.id} className={`vandrouka-message-row ${message.is_deleted ? "is-deleted" : ""}`}>
          <div className="vandrouka-message-main">
            <div className="vandrouka-message-meta">
              <strong>{message.author || message.author_email || "Неизвестный автор"}</strong>
              {message.author_email && <small>{message.author_email}</small>}
              <time dateTime={message.created_at}>{datetime(message.created_at)}</time>
              <span className="vandrouka-status-pill is-neutral">{messageType[message.type] ?? message.type}</span>
              {message.is_deleted && <span className="vandrouka-status-pill is-danger">Скрыто</span>}
              {message.edited_at && <small title={datetime(message.edited_at)}>Изменено</small>}
            </div>
            <p className="vandrouka-message-text">{message.text || (message.type === "poll" ? "Опрос / вложение — подробности в JSON" : "Текст отсутствует")}</p>
          </div>
          <div className="vandrouka-message-actions">
            <button type="button" className="vandrouka-button is-secondary is-small" onClick={() => setSelectedJson(message)}>JSON</button>
            <button type="button" className={`vandrouka-button ${message.is_deleted ? "is-secondary" : "is-danger-ghost"} is-small`}
              disabled={Boolean(busyMessage)} onClick={() => void moderate(message)}>
              {busyMessage === message.id ? "Сохраняем…" : message.is_deleted ? "Восстановить" : "Скрыть"}
            </button>
          </div>
        </div>)}
        {!loadingChild && current && <footer className="vandrouka-pagination">
          <span>Сообщений: {current.total}</span>
          <button type="button" className="vandrouka-button is-secondary is-small" disabled={childPage <= 1 || Boolean(busyMessage)} onClick={() => setChildPages((prev) => ({ ...prev, [trip.id]: childPage - 1 }))}>Назад</button>
          <span>{childPage} / {currentPages}</span>
          <button type="button" className="vandrouka-button is-secondary is-small" disabled={childPage >= currentPages || Boolean(busyMessage)} onClick={() => setChildPages((prev) => ({ ...prev, [trip.id]: childPage + 1 }))}>Вперёд</button>
        </footer>}
      </div>}
    </article>)}
    {!loading && groups && <footer className="vandrouka-pagination">
      <span>Поездок: {groups.total}</span>
      <button type="button" className="vandrouka-button is-secondary is-small" disabled={page <= 1} onClick={() => switchTripPage(page - 1)}>Назад</button>
      <span>{page} / {groupPages}</span>
      <button type="button" className="vandrouka-button is-secondary is-small" disabled={page >= groupPages} onClick={() => switchTripPage(page + 1)}>Вперёд</button>
    </footer>}
    {selectedJson && typeof document !== "undefined" && createPortal(<div className="vandrouka-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedJson(null); }}><aside ref={jsonDrawerRef} tabIndex={-1} className="vandrouka-drawer" role="dialog" aria-modal="true" aria-label="Данные сообщения JSON" onMouseDown={(event) => event.stopPropagation()}>
      <header><h2>JSON сообщения</h2><button type="button" className="vandrouka-button is-secondary" onClick={() => setSelectedJson(null)}>Закрыть</button></header>
      <section><pre>{JSON.stringify(selectedJson, null, 2)}</pre></section>
    </aside></div>, document.body)}
  </section>;
}
