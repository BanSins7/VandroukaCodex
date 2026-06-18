import type { CollectionConfig } from "payload";
import { verify as totpVerify } from "otplib";

export const AdminUsers: CollectionConfig = {
  slug: "admin-users",
  auth: true,
  admin: {
    useAsTitle: "email",
    group: "Система",
    description: "Администраторы панели управления",
  },
  labels: {
    singular: "Администратор",
    plural: "Администраторы",
  },
  access: {
    read: ({ req }) => !!req.user,
    create: ({ req }) => !!req.user,
    update: ({ req }) => !!req.user,
    delete: ({ req }) => !!req.user,
  },
  hooks: {
    beforeLogin: [
      async ({ user, req }) => {
        if (!user.totp_enabled) return user;
        const totpToken = (req.data as Record<string, unknown> | undefined)?.totpToken as string | undefined;
        if (!totpToken) {
          throw new Error("TOTP_REQUIRED");
        }
        const result = await totpVerify({ token: totpToken, secret: user.totp_secret as string });
        const valid = result && (result as { valid?: boolean }).valid !== false;
        if (!valid) {
          throw new Error("TOTP_INVALID");
        }
        return user;
      },
    ],
  },
  fields: [
    {
      name: "name",
      type: "text",
      label: "Имя",
      required: true,
    },
    {
      name: "role",
      type: "select",
      label: "Роль",
      defaultValue: "admin",
      options: [
        { label: "Суперадмин", value: "superadmin" },
        { label: "Администратор", value: "admin" },
        { label: "Менеджер контента", value: "content-manager" },
        { label: "Модератор", value: "moderator" },
      ],
      required: true,
    },
    {
      name: "totp_enabled",
      type: "checkbox",
      label: "2FA включена",
      defaultValue: false,
      admin: {
        description: "Двухфакторная аутентификация (TOTP). Настройте через API: POST /api/admin/2fa/setup",
        readOnly: true,
      },
    },
    {
      name: "totp_secret",
      type: "text",
      label: "TOTP Secret",
      admin: {
        hidden: true,
      },
      access: {
        read: () => false,
        update: () => false,
      },
    },
  ],
};
