import type { CollectionConfig } from "payload";

/**
 * Коллекция поездок.
 * Slug "app-trips" → таблица Payload "app_trips".
 * Данные синхронизируются с основной таблицей `trips` через хуки.
 */
export const Trips: CollectionConfig = {
  slug: "app-trips",
  versions: {
    drafts: true,
  },
  admin: {
    useAsTitle: "name",
    group: "Контент",
    description: "Все поездки пользователей платформы",
    defaultColumns: ["name", "ownerEmail", "start_date", "end_date", "total_budget", "is_flagged", "createdAt"],
  },
  labels: {
    singular: "Поездка",
    plural: "Поездки",
  },
  access: {
    read: ({ req }) => !!req.user,
    create: () => false,
    update: ({ req }) => !!req.user,
    delete: ({ req }) => {
      const role = (req.user as any)?.role;
      return role === "superadmin" || role === "admin";
    },
  },
  hooks: {
    afterRead: [
      async ({ doc, req }) => {
        if (!doc?.externalId) return doc;
        try {
          const result = await req.payload.db.pool.query(
            `SELECT t.id, t.name, t.description, t.start_date, t.end_date,
                    t.total_budget, t.is_flagged, t.flag_reason, t.created_at,
                    u.email AS owner_email, u.name AS owner_name
             FROM trips t
             LEFT JOIN users u ON u.id = t.owner_id
             WHERE t.id = $1`,
            [doc.externalId]
          );
          if (result.rows[0]) {
            const row = result.rows[0];
            return {
              ...doc,
              name: row.name,
              description: row.description,
              start_date: row.start_date,
              end_date: row.end_date,
              total_budget: row.total_budget,
              is_flagged: row.is_flagged,
              flag_reason: row.flag_reason,
              ownerEmail: row.owner_email,
              ownerName: row.owner_name,
              originalCreatedAt: row.created_at,
            };
          }
        } catch {
          // ignore
        }
        return doc;
      },
    ],
    afterChange: [
      async ({ doc, req, operation }) => {
        if (operation !== "update" || !doc?.externalId) return doc;
        try {
          await req.payload.db.pool.query(
            `UPDATE trips SET
               name        = $1,
               description = $2,
               is_flagged  = $3,
               flag_reason = $4,
               updated_at  = NOW()
             WHERE id = $5`,
            [
              doc.name,
              doc.description ?? "",
              doc.is_flagged ?? false,
              doc.flag_reason ?? null,
              doc.externalId,
            ]
          );
        } catch (err) {
          console.error("[Trips hook] Failed to sync to main trips table:", err);
        }
        return doc;
      },
    ],
    // При удалении через Payload — удаляем и из основной таблицы
    afterDelete: [
      async ({ doc, req }) => {
        if (!doc?.externalId) return;
        try {
          await req.payload.db.pool.query(
            "DELETE FROM trips WHERE id = $1",
            [doc.externalId]
          );
        } catch (err) {
          console.error("[Trips hook] Failed to delete from main trips table:", err);
        }
      },
    ],
  },
  fields: [
    {
      name: "externalId",
      type: "text",
      label: "UUID в основной БД",
      required: true,
      unique: true,
      admin: {
        readOnly: true,
        position: "sidebar",
      },
    },
    {
      name: "name",
      type: "text",
      label: "Название поездки",
      required: true,
    },
    {
      name: "description",
      type: "textarea",
      label: "Описание",
    },
    {
      name: "ownerEmail",
      type: "email",
      label: "Email владельца",
      admin: {
        readOnly: true,
        position: "sidebar",
      },
    },
    {
      name: "ownerName",
      type: "text",
      label: "Имя владельца",
      admin: {
        readOnly: true,
        position: "sidebar",
      },
    },
    {
      name: "start_date",
      type: "date",
      label: "Дата начала",
      admin: {
        readOnly: true,
        date: { pickerAppearance: "dayOnly", displayFormat: "dd.MM.yyyy" },
      },
    },
    {
      name: "end_date",
      type: "date",
      label: "Дата окончания",
      admin: {
        readOnly: true,
        date: { pickerAppearance: "dayOnly", displayFormat: "dd.MM.yyyy" },
      },
    },
    {
      name: "total_budget",
      type: "number",
      label: "Бюджет (EUR)",
      admin: { readOnly: true },
    },
    {
      name: "is_flagged",
      type: "checkbox",
      label: "Отмечена для проверки",
      defaultValue: false,
      admin: {
        description: "Отметить поездку для ручной проверки модератором",
      },
    },
    {
      name: "flag_reason",
      type: "textarea",
      label: "Причина проверки",
      admin: {
        condition: (data) => !!data.is_flagged,
      },
    },
    {
      name: "originalCreatedAt",
      type: "text",
      label: "Дата создания",
      admin: {
        readOnly: true,
        position: "sidebar",
      },
    },
  ],
};
