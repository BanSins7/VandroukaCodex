import type { CollectionConfig } from "payload";

/**
 * Коллекция пользователей приложения Vandrouka.
 *
 * Payload создаёт свою таблицу `payload_users` (slug = "users" → таблица "users" конфликтует
 * с существующей, поэтому используем slug "app-users" → таблица "app_users").
 *
 * Данные синхронизируются с основной таблицей `users` через хуки afterRead/beforeChange.
 * Это позволяет безопасно читать и редактировать пользователей без риска сломать
 * существующую схему Express-сервера.
 */
export const Users: CollectionConfig = {
  slug: "app-users",
  admin: {
    useAsTitle: "email",
    group: "Пользователи",
    description: "Зарегистрированные пользователи платформы",
    defaultColumns: ["name", "email", "subscription_tier", "is_verified", "is_banned", "createdAt"],
  },
  labels: {
    singular: "Пользователь",
    plural: "Пользователи",
  },
  access: {
    read: ({ req }) => !!req.user,
    create: () => false, // создание только через API приложения
    update: ({ req }) => !!req.user,
    delete: ({ req }) => (req.user as any)?.role === "superadmin",
  },
  // Payload создаёт таблицу app_users — мы заполняем её через хук afterOperation
  hooks: {
    // При чтении — подтягиваем актуальные данные из основной таблицы users
    afterRead: [
      async ({ doc, req }) => {
        if (!doc?.externalId) return doc;
        try {
          const result = await req.payload.db.pool.query(
            `SELECT id, email, name, avatar, is_verified, is_banned, ban_reason,
                    subscription_tier, created_at, updated_at
             FROM users WHERE id = $1`,
            [doc.externalId]
          );
          if (result.rows[0]) {
            const row = result.rows[0];
            return {
              ...doc,
              email: row.email,
              name: row.name,
              avatar: row.avatar,
              is_verified: row.is_verified,
              is_banned: row.is_banned,
              ban_reason: row.ban_reason,
              subscription_tier: row.subscription_tier ?? "FREE",
              originalCreatedAt: row.created_at,
            };
          }
        } catch {
          // Если запрос не удался — возвращаем doc как есть
        }
        return doc;
      },
    ],
    // При обновлении — синхронизируем изменения обратно в основную таблицу
    afterChange: [
      async ({ doc, req, operation }) => {
        if (operation !== "update" || !doc?.externalId) return doc;
        try {
          await req.payload.db.pool.query(
            `UPDATE users SET
               name              = $1,
               is_verified       = $2,
               is_banned         = $3,
               ban_reason        = $4,
               subscription_tier = $5,
               updated_at        = NOW()
             WHERE id = $6`,
            [
              doc.name,
              doc.is_verified ?? false,
              doc.is_banned ?? false,
              doc.ban_reason ?? null,
              doc.subscription_tier ?? "FREE",
              doc.externalId,
            ]
          );
        } catch (err) {
          console.error("[Users hook] Failed to sync to main users table:", err);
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
        description: "UUID пользователя из таблицы users (основная БД)",
        position: "sidebar",
      },
    },
    {
      name: "email",
      type: "email",
      label: "Email",
      admin: {
        readOnly: true,
        description: "Синхронизируется из основной БД",
      },
    },
    {
      name: "name",
      type: "text",
      label: "Имя",
      required: true,
    },
    {
      name: "avatar",
      type: "text",
      label: "Аватар (URL)",
      admin: {
        readOnly: true,
      },
    },
    {
      name: "is_verified",
      type: "checkbox",
      label: "Email подтверждён",
      defaultValue: false,
      admin: {
        description: "Вручную подтвердить email пользователя",
      },
    },
    {
      name: "subscription_tier",
      type: "select",
      label: "Тариф подписки",
      defaultValue: "FREE",
      options: [
        { label: "Free (бесплатный)", value: "FREE" },
        { label: "Paid (€13/мес)", value: "PAID" },
        { label: "Escort (€33/мес)", value: "ESCORT" },
      ],
    },
    {
      name: "is_banned",
      type: "checkbox",
      label: "Заблокирован",
      defaultValue: false,
      admin: {
        description: "Заблокированный пользователь не может войти в систему",
      },
    },
    {
      name: "ban_reason",
      type: "textarea",
      label: "Причина блокировки",
      admin: {
        condition: (data) => !!data.is_banned,
        description: "Укажите причину блокировки",
      },
    },
    {
      name: "originalCreatedAt",
      type: "text",
      label: "Дата регистрации",
      admin: {
        readOnly: true,
        position: "sidebar",
      },
    },
  ],
};
