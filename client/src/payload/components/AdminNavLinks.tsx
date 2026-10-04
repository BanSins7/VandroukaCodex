"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@payloadcms/ui";

import { RESOURCE_ROLE_POLICY, roleAllowed } from "@/admin/rolePolicy";

const groups = [
  {
    title: "Операционные данные",
    links: [
      ["Пользователи", "users"],
      ["Поездки", "trips"],
      ["Участники поездок", "members"],
      ["Приглашения", "invites"],
      ["Друзья", "friends"],
      ["Бронирования", "bookings"],
      ["Уведомления", "notifications"],
      ["Платежи", "billing-payments"],
      ["Подписки", "billing-subscriptions"],
      ["Заявки сопровождения", "escort-requests"],
      ["Состояние RAG", "rag-health"],
    ],
  },
  {
    title: "Контент BELTRIP",
    links: [
      ["Каталог мест", "catalog"],
      ["Новости", "news"],
      ["Заявки партнёров", "partner-requests"],
    ],
  },
  {
    title: "Модерация",
    links: [["Сообщения", "messages"]],
  },
  {
    title: "Система",
    links: [["Журнал действий", "audit"]],
  },
] as const;

type ResourceKey = keyof typeof RESOURCE_ROLE_POLICY;

export default function AdminNavLinks() {
  const { user } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const role = (user as { role?: string } | null)?.role;
  const activeResource = pathname === "/admin/data" ? (searchParams.get("resource") ?? "") : "";

  return (
    <div className="vandrouka-nav-groups">
      {groups.map((group) => {
        const visibleLinks = group.links.filter(([, resource]) => roleAllowed(role, RESOURCE_ROLE_POLICY[resource as ResourceKey]));
        if (visibleLinks.length === 0) return null;
        return (
          <section key={group.title}>
            <strong>{group.title}</strong>
            {visibleLinks.map(([label, resource]) => (
              <Link
                key={resource}
                href={`/admin/data?resource=${resource}`}
                className={activeResource === resource ? "is-active" : undefined}
              >
                {label}
              </Link>
            ))}
          </section>
        );
      })}
    </div>
  );
}
