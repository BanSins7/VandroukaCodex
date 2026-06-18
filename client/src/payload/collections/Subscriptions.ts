import type { CollectionConfig } from "payload";

/**
 * Коллекция подписок пользователей.
 * Новая таблица `subscriptions` — управляется через Payload.
 */
export const Subscriptions: CollectionConfig = {
  slug: "subscriptions",
  admin: {
    useAsTitle: "id",
    group: "Пользователи",
    description: "Подписки пользователей на тарифные планы",
    defaultColumns: ["user_id", "tier", "status", "start_date", "end_date"],
  },
  labels: {
    singular: "Подписка",
    plural: "Подписки",
  },
  access: {
    read: ({ req }) => !!req.user,
    create: ({ req }) => !!req.user,
    update: ({ req }) => !!req.user,
    delete: ({ req }) => {
      const role = (req.user as any)?.role;
      return role === "superadmin";
    },
  },
  timestamps: true,
  fields: [
    {
      name: "user_id",
      type: "text",
      label: "ID пользователя",
      required: true,
      admin: {
        description: "UUID пользователя из таблицы users",
      },
    },
    {
      name: "tier",
      type: "select",
      label: "Тариф",
      required: true,
      defaultValue: "FREE",
      options: [
        { label: "Free (бесплатный)", value: "FREE" },
        { label: "Paid (€13/мес)", value: "PAID" },
        { label: "Escort (€33/мес)", value: "ESCORT" },
      ],
    },
    {
      name: "status",
      type: "select",
      label: "Статус",
      required: true,
      defaultValue: "active",
      options: [
        { label: "Активна", value: "active" },
        { label: "Отменена", value: "cancelled" },
        { label: "Истекла", value: "expired" },
        { label: "На паузе", value: "paused" },
        { label: "Пробный период", value: "trial" },
      ],
    },
    {
      name: "start_date",
      type: "date",
      label: "Дата начала",
      required: true,
      admin: {
        date: {
          pickerAppearance: "dayOnly",
          displayFormat: "dd.MM.yyyy",
        },
      },
    },
    {
      name: "end_date",
      type: "date",
      label: "Дата окончания",
      admin: {
        description: "Пусто = бессрочная подписка",
        date: {
          pickerAppearance: "dayOnly",
          displayFormat: "dd.MM.yyyy",
        },
      },
    },
    {
      name: "auto_renew",
      type: "checkbox",
      label: "Автопродление",
      defaultValue: false,
    },
    {
      name: "payment_method",
      type: "select",
      label: "Способ оплаты",
      options: [
        { label: "Карта", value: "card" },
        { label: "Банковский перевод", value: "bank_transfer" },
        { label: "Вручную (администратор)", value: "manual" },
        { label: "Промокод", value: "promo" },
      ],
    },
    {
      name: "amount_paid",
      type: "number",
      label: "Сумма оплаты (EUR)",
      defaultValue: 0,
      admin: {
        description: "Фактически оплаченная сумма",
      },
    },
    {
      name: "notes",
      type: "textarea",
      label: "Заметки администратора",
      admin: {
        description: "Внутренние заметки (не видны пользователю)",
      },
    },
  ],
};
