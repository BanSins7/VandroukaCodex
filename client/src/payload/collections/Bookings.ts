import type { CollectionConfig } from "payload";

/**
 * Коллекция бронирований.
 * Slug "app-bookings" → таблица Payload "app_bookings".
 * Синхронизируется с основной таблицей `bookings`.
 */
export const Bookings: CollectionConfig = {
  slug: "app-bookings",
  versions: {
    drafts: true,
  },
  admin: {
    useAsTitle: "type",
    group: "Контент",
    description: "Бронирования билетов, отелей и трансферов",
    defaultColumns: ["type", "status", "tripName", "userEmail", "createdAt"],
  },
  labels: {
    singular: "Бронирование",
    plural: "Бронирования",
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
            `SELECT b.id, b.type, b.status, b.details, b.created_at,
                    t.name AS trip_name,
                    u.email AS user_email, u.name AS user_name
             FROM bookings b
             LEFT JOIN trips t ON t.id = b.trip_id
             LEFT JOIN users u ON u.id = b.user_id
             WHERE b.id = $1`,
            [doc.externalId]
          );
          if (result.rows[0]) {
            const row = result.rows[0];
            return {
              ...doc,
              type: row.type,
              status: row.status,
              details: row.details,
              tripName: row.trip_name,
              userEmail: row.user_email,
              userName: row.user_name,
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
            `UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2`,
            [doc.status, doc.externalId]
          );
        } catch (err) {
          console.error("[Bookings hook] Failed to sync:", err);
        }
        return doc;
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
      name: "type",
      type: "select",
      label: "Тип",
      options: [
        { label: "Билет", value: "ticket" },
        { label: "Отель", value: "hotel" },
        { label: "Трансфер", value: "transfer" },
        { label: "Активность", value: "activity" },
        { label: "Питание", value: "food" },
        { label: "Другое", value: "other" },
      ],
      admin: { readOnly: true },
    },
    {
      name: "status",
      type: "select",
      label: "Статус",
      required: true,
      defaultValue: "pending",
      options: [
        { label: "Ожидает", value: "pending" },
        { label: "Подтверждено", value: "confirmed" },
        { label: "Отменено", value: "cancelled" },
        { label: "Завершено", value: "completed" },
      ],
    },
    {
      name: "tripName",
      type: "text",
      label: "Поездка",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "userEmail",
      type: "email",
      label: "Email пользователя",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "userName",
      type: "text",
      label: "Имя пользователя",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "details",
      type: "textarea",
      label: "Детали (JSON)",
      admin: { readOnly: true },
    },
    {
      name: "originalCreatedAt",
      type: "text",
      label: "Дата создания",
      admin: { readOnly: true, position: "sidebar" },
    },
  ],
};
