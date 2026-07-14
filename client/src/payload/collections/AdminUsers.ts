import { APIError, type CollectionConfig } from "payload";
import { verify as totpVerify } from "otplib";
import { writePayloadAudit } from "../audit";

export const AdminUsers: CollectionConfig = {
  slug: "admin-users",
  auth: {
    forgotPassword: {
      expiration: 60 * 60 * 1000,
      generateEmailSubject: () => "Сброс пароля Vandrouka Admin",
      generateEmailHTML: ({ token }) => {
        const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
        const url = `${origin}/admin/reset/${token}`;
        return `<p>Получен запрос на сброс пароля Vandrouka Admin.</p><p><a href="${url}">Установить новый пароль</a></p><p>Ссылка действует один час. Если это были не вы, проигнорируйте письмо.</p><p>${url}</p>`;
      },
    },
  },
  admin: {
    useAsTitle: "email",
    group: "Система",
    description: "Администраторы панели управления",
    hidden: ({ user }) => (user as { role?: string } | undefined)?.role !== "superadmin",
  },
  labels: {
    singular: "Администратор",
    plural: "Администраторы",
  },
  access: {
    read: ({ req }) => {
      if ((req.user as { role?: string } | undefined)?.role === "superadmin") return true;
      return req.user ? { id: { equals: req.user.id } } : false;
    },
    create: ({ req }) => (req.user as { role?: string } | undefined)?.role === "superadmin",
    update: ({ req }) => {
      if ((req.user as { role?: string } | undefined)?.role === "superadmin") return true;
      return req.user ? { id: { equals: req.user.id } } : false;
    },
    delete: ({ req }) => (req.user as { role?: string } | undefined)?.role === "superadmin",
  },
  hooks: {
    beforeLogin: [
      async ({ user, req }) => {
        if (!user.totp_enabled) return user;
        const totpToken = (req.data as Record<string, unknown> | undefined)?.totpToken as string | undefined;
        if (!totpToken) {
          throw new APIError("TOTP_REQUIRED", 401);
        }
        const result = await totpVerify({ token: totpToken, secret: user.totp_secret as string });
        const valid = result && (result as { valid?: boolean }).valid !== false;
        if (!valid) {
          throw new APIError("TOTP_INVALID", 401);
        }
        return user;
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        if (!req.user) return doc;
        await writePayloadAudit(req, `admin.${operation}`, "admin_users", doc.id,
          previousDoc ? { email: previousDoc.email, name: previousDoc.name, role: previousDoc.role } : null,
          { email: doc.email, name: doc.name, role: doc.role });
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await writePayloadAudit(req, "admin.delete", "admin_users", doc.id,
          { email: doc.email, name: doc.name, role: doc.role }, null);
        return doc;
      },
    ],
  },
  fields: [
    {
      name: "name",
      type: "text",
      label: "Имя",
      required: true,
      access: {
        update: ({ req }) => (req.user as { role?: string } | undefined)?.role === "superadmin",
      },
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
      access: {
        update: ({ req }) => (req.user as { role?: string } | undefined)?.role === "superadmin",
      },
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
