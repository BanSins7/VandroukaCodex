"use client";

import { useAuth } from "@payloadcms/ui";
import Link from "next/link";

const groups = [
  {
    title: "Пользователи и поездки",
    roles: ["superadmin", "admin"],
    links: [["Пользователи", "users"], ["Поездки", "trips"], ["Участники поездок", "members"], ["Приглашения", "invites"], ["Друзья", "friends"]],
  },
  { title: "Модерация", roles: ["superadmin", "admin", "moderator"], links: [["Сообщения", "messages"]] },
  { title: "Операции", roles: ["superadmin", "admin"], links: [["Заявки сопровождения", "escort-requests"]] },
  { title: "Финансы", roles: ["superadmin", "admin"], links: [["Платежи", "billing-payments"], ["Подписки", "billing-subscriptions"]] },
  { title: "Каталог и новости", roles: ["superadmin", "admin", "content-manager"], links: [["Каталог мест", "catalog"], ["Новости", "news"], ["Заявки партнёров", "partner-requests"]] },
  { title: "Система", roles: ["superadmin", "admin"], links: [["Технический мониторинг / RAG", "rag-health"]] },
  { title: "Аудит", roles: ["superadmin"], links: [["Журнал действий", "audit"]] },
] as const;

export default function AdminNavLinks() {
  const { user } = useAuth();
  const role = String((user as { role?: string } | null)?.role ?? "");
  return (
    <div className="vandrouka-nav-groups">
      <Link className="vandrouka-admin-home-link" href="/admin">Обзор</Link>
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
    </div>
  );
}
