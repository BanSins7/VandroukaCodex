import type { ReactNode } from "react";
import "@/payload/styles/admin.css";

export const metadata = {
  title: "Вход — BELTRIP Admin",
  description: "Вход в панель управления BELTRIP",
};

export default function AdminLoginStandaloneLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
