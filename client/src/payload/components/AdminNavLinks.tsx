"use client";

import { useAuth } from "@payloadcms/ui";
import Link from "next/link";

const groups = [
  { title: "Работа", roles: ["superadmin", "admin"], links: [["Пользователи", "users"], ["Поездки", "trips"], ["Участники", "members"], ["Приглашения", "invites"], ["Друзья", "friends"]] },
  { title: "Модерация", roles: ["superadmin", "admin", "moderator"], links: [["Сообщения", "messages"]] },
  { title: "Операции", roles: ["superadmin", "admin"], links: [["Заявки сопровождения", "escort-requests"]] },
  { title: "Биллинг", roles: ["superadmin", "admin"], links: [["Платежи", "billing-payments"], ["Подписки", "billing-subscriptions"]] },
  { title: "Контент", roles: ["superadmin", "admin", "content-manager"], links: [["Каталог мест", "catalog"], ["Новости", "news"], ["Заявки партнёров", "partner-requests"]] },
  { title: "Система", roles: ["superadmin", "admin"], links: [["Технический мониторинг / RAG", "rag-health"]] },
  { title: "Аудит", roles: ["superadmin"], links: [["Журнал действий", "audit"]] },
] as const;

const cmsLinks = [
  ["Статические страницы", "/admin/collections/pages"],
  ["Участники", "/admin/collections/participants"],
  ["Чемпионаты", "/admin/collections/championships"],
  ["События", "/admin/collections/events"],
  ["Возможности", "/admin/collections/opportunities"],
  ["Блог", "/admin/collections/blog-posts"],
  ["Жюри", "/admin/collections/jury-members"],
  ["FAQ", "/admin/collections/faq-items"],
] as const;

export default function AdminNavLinks() {
  const { user } = useAuth();
  const role = String((user as { role?: string } | null)?.role ?? "");
  return (
    <div className="vandrouka-nav-groups">
      <Link className="vandrouka-security-link" href="/admin">Обзор</Link>
      <Link className="vandrouka-security-link" href="/admin/security">Безопасность и 2FA</Link>
      {groups
        .filter((group) => group.roles.includes(role as never))
        .map((group) => (
          <section key={group.title}>
            <strong>{group.title}</strong>
            {group.links.map(([label, resource]) => (
              <Link key={resource} href={`/admin/data?resource=${resource}`}>{label}</Link>
            ))}
          </section>
        ))}
      {["superadmin", "admin", "content-manager"].includes(role) && (
        <section>
          <strong>CMS CRUD</strong>
          {cmsLinks.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
        </section>
      )}
    </div>
  );
}
