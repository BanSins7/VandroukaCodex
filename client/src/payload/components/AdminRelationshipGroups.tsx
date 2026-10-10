"use client";

import { useEffect, useState } from "react";
import { AdminToast, useAdminToast } from "./AdminToast";

type Resource = "members" | "friends";
type Parent = { id: string; title: string; subtitle: string; count: number };
type Member = { trip_id: string; user_id: string; email: string; name: string; role: string; status: string | null; joined_at: string; is_owner: boolean };
type Friend = { friend_id: string; friend_email: string; friend_name: string; shared_count: number; became_friends_at: string };
type GroupResult = { rows: Parent[]; total: number; page: number; limit: number };

const dateLabel = (raw: string | null | undefined) => {
  if (!raw) return "—";
  const value = new Date(raw);
  return Number.isNaN(value.getTime()) ? "—" : value.toLocaleDateString("ru-RU");
};

export default function AdminRelationshipGroups({ resource, search }: { resource: Resource; search: string }) {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [groups, setGroups] = useState<GroupResult | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [children, setChildren] = useState<Record<string, Member[] | Friend[]>>({});
  const [loading, setLoading] = useState(false);
  const [loadingChild, setLoadingChild] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const { toast, showToast, dismissToast } = useAdminToast();
  function setError(message: string) { if (message) showToast(message); }
  const [notice, setNotice] = useState("");

  useEffect(() => { setPage(1); setExpanded(null); setChildren({}); }, [resource, search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const qs = new URLSearchParams({ page: String(page), q: search });
    void fetch(`/api/admin/resources/grouped/${resource}?${qs}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Не удалось загрузить данные");
        if (!controller.signal.aborted) setGroups(payload as GroupResult);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Ошибка загрузки");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [resource, search, page, reload]);

  async function loadChildren(id: string) {
    setLoadingChild(id);
    setError("");
    try {
      const response = await fetch(`/api/admin/resources/grouped/${resource}?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось загрузить участников");
      setChildren((previous) => ({ ...previous, [id]: payload.rows as Member[] | Friend[] }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить список");
    } finally {
      setLoadingChild(null);
    }
  }

  function toggle(id: string) {
    if (expanded === id) { setExpanded(null); return; }
    setExpanded(id);
    if (!children[id]) void loadChildren(id);
  }

  async function transferOrganizer(tripId: string, userId: string, email: string) {
    if (!window.confirm(`Назначить ${email} организатором? Текущий организатор станет обычным участником, а право владения поездкой перейдёт новому.`)) return;
    setSaving(userId);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/operations/trip-members/transfer", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId, userId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Не удалось передать роль");
      setNotice(`Организатор поездки изменён: ${email}`);
      await loadChildren(tripId);
      setReload((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось передать роль");
    } finally {
      setSaving(null);
    }
  }

  const count = groups?.total ?? 0;
  const pages = groups ? Math.max(1, Math.ceil(count / groups.limit)) : 1;

  return <section className="vandrouka-relationship-groups" aria-label={resource === "members" ? "Поездки и участники" : "Пользователи и друзья"}>
    <div className="vandrouka-relationship-summary">
      <span>{resource === "members" ? "Поездок с участниками" : "Пользователей с друзьями"}: <strong>{count}</strong></span>
      <small>Выберите строку со стрелкой, чтобы открыть список.</small>
    </div>
    <AdminToast toast={toast} onClose={dismissToast} />
    {notice && <div className="vandrouka-admin-notice" role="status">{notice}</div>}
    {loading && <p role="status">Загрузка…</p>}
    {!loading && groups?.rows.length === 0 && <p className="vandrouka-empty">По этому запросу записей нет.</p>}
    {!loading && groups?.rows.map((group) => <article key={`${resource}-${group.id}`} className="vandrouka-relationship-group">
      <button
        type="button"
        className="vandrouka-relationship-trigger"
        aria-expanded={expanded === group.id}
        aria-controls={`vandrouka-group-${resource}-${group.id}`}
        onClick={() => toggle(group.id)}
      >
        <span className={`vandrouka-relationship-arrow ${expanded === group.id ? "is-open" : ""}`} aria-hidden="true">›</span>
        <span className="vandrouka-relationship-headline"><strong title={group.title}>{group.title}</strong><small>{group.subtitle}</small></span>
        <span className="vandrouka-relationship-count">{group.count} {resource === "members" ? "участн." : "друзей"}</span>
      </button>
      {expanded === group.id && <div id={`vandrouka-group-${resource}-${group.id}`} className="vandrouka-relationship-content">
        {loadingChild === group.id && <p role="status">Загружаем список…</p>}
        {resource === "members" && (children[group.id] as Member[] | undefined)?.map((member) => <div key={member.user_id} className="vandrouka-relationship-child">
          <div className="vandrouka-relationship-person"><strong>{member.name || member.email}</strong><span>{member.email}</span></div>
          <div className="vandrouka-relationship-details"><span className={`vandrouka-status-pill ${member.is_owner ? "is-success" : "is-neutral"}`}>{member.is_owner ? "Организатор" : "Участник"}</span><small>{member.status === "ready" ? "Finished" : member.status === "planning" ? "Planning" : (member.status || "—")}</small></div>
          {member.is_owner
            ? <span className="vandrouka-relationship-current">Текущий организатор</span>
            : <button type="button" className="vandrouka-button is-secondary is-small" disabled={Boolean(saving) || loadingChild === group.id} onClick={() => void transferOrganizer(group.id, member.user_id, member.email)}>{saving === member.user_id ? "Сохраняем…" : "Сделать организатором"}</button>}
        </div>)}
        {resource === "friends" && (children[group.id] as Friend[] | undefined)?.map((friend) => <div key={friend.friend_id} className="vandrouka-relationship-child">
          <div className="vandrouka-relationship-person"><strong>{friend.friend_name || friend.friend_email}</strong><span>{friend.friend_email}</span></div>
          <div className="vandrouka-relationship-details"><small>Стал другом: {dateLabel(friend.became_friends_at)}</small>{Number(friend.shared_count) > 0 && <small>Общих друзей: {friend.shared_count}</small>}</div>
        </div>)}
      </div>}
    </article>)}
    {!loading && groups && <footer className="vandrouka-pagination">
      <span>Всего: {count}</span>
      <button type="button" className="vandrouka-button is-secondary is-small" disabled={page <= 1} onClick={() => { setPage((value) => value - 1); setExpanded(null); setChildren({}); }}>Назад</button>
      <span>{page} / {pages}</span>
      <button type="button" className="vandrouka-button is-secondary is-small" disabled={page >= pages} onClick={() => { setPage((value) => value + 1); setExpanded(null); setChildren({}); }}>Вперёд</button>
    </footer>}
  </section>;
}
