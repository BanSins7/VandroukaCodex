import type { CollectionConfig } from "payload";

/**
 * Коллекция сообщений группового чата для модерации.
 * Slug "app-messages" → таблица Payload "app_messages".
 * Синхронизируется с основной таблицей `group_messages`.
 */
export const GroupMessages: CollectionConfig = {
  slug: "app-messages",
  admin: {
    useAsTitle: "text",
    group: "Модерация",
    description: "Сообщения в групповых чатах поездок",
    defaultColumns: ["text", "tripName", "userName", "is_deleted", "createdAt"],
  },
  labels: {
    singular: "Сообщение",
    plural: "Сообщения",
  },
  access: {
    read: ({ req }) => !!req.user,
    create: () => false,
    update: ({ req }) => {
      const role = (req.user as any)?.role;
      return role === "superadmin" || role === "admin" || role === "moderator";
    },
    delete: ({ req }) => {
      const role = (req.user as any)?.role;
      return role === "superadmin" || role === "admin" || role === "moderator";
    },
  },
  hooks: {
    afterRead: [
      async ({ doc, req }) => {
        if (!doc?.externalId) return doc;
        try {
          const result = await req.payload.db.pool.query(
            `SELECT gm.id, gm.text, gm.type, gm.created_at, gm.is_deleted,
                    t.name AS trip_name,
                    u.name AS user_name, u.email AS user_email
             FROM group_messages gm
             LEFT JOIN trips t ON t.id = gm.trip_id
             LEFT JOIN users u ON u.id = gm.user_id
             WHERE gm.id = $1`,
            [doc.externalId]
          );
          if (result.rows[0]) {
            const row = result.rows[0];
            return {
              ...doc,
              text: row.text,
              type: row.type,
              is_deleted: row.is_deleted,
              tripName: row.trip_name,
              userName: row.user_name,
              userEmail: row.user_email,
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
            `UPDATE group_messages SET is_deleted = $1 WHERE id = $2`,
            [doc.is_deleted ?? false, doc.externalId]
          );
        } catch (err) {
          console.error("[GroupMessages hook] Failed to sync:", err);
        }
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        if (!doc?.externalId) return;
        try {
          // Мягкое удаление — помечаем как удалённое
          await req.payload.db.pool.query(
            "UPDATE group_messages SET is_deleted = TRUE WHERE id = $1",
            [doc.externalId]
          );
        } catch (err) {
          console.error("[GroupMessages hook] Failed to soft-delete:", err);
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
      name: "text",
      type: "textarea",
      label: "Текст сообщения",
      admin: {
        readOnly: true,
        description: "Текст нельзя редактировать — только удалить",
      },
    },
    {
      name: "type",
      type: "select",
      label: "Тип",
      options: [
        { label: "Пользователь", value: "user" },
        { label: "Система", value: "system" },
      ],
      admin: { readOnly: true },
    },
    {
      name: "is_deleted",
      type: "checkbox",
      label: "Удалено модератором",
      defaultValue: false,
      admin: {
        description: "Мягкое удаление — сообщение скрывается в чате",
      },
    },
    {
      name: "tripName",
      type: "text",
      label: "Поездка",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "userName",
      type: "text",
      label: "Автор",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "userEmail",
      type: "email",
      label: "Email автора",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "originalCreatedAt",
      type: "text",
      label: "Дата отправки",
      admin: { readOnly: true, position: "sidebar" },
    },
  ],
};
