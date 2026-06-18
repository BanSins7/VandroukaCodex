import type { ReactNode } from "react";

// Root layout is intentionally minimal.
// Each route group has its own layout with <html>/<body>:
//   (app)/layout.tsx    — main application
//   (payload)/layout.tsx — Payload CMS admin
export default function RootLayout({ children }: { children: ReactNode }) {
  return children;
}
