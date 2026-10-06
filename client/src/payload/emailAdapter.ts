import type { EmailAdapter } from "payload";

import { getBackendApiUrl } from "@/lib/backendUrl";

function address(value: unknown): string {
  if (typeof value === "string") return value;

  if (Array.isArray(value)) {
    for (const item of value) {
      const resolved = address(item);
      if (resolved) return resolved;
    }
    return "";
  }

  if (value && typeof value === "object" && "address" in value) {
    const resolved = (value as { address?: unknown }).address;
    return typeof resolved === "string" ? resolved : "";
  }

  return "";
}

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Buffer.isBuffer(value)) return value.toString("utf8");
  return value == null ? "" : String(value);
}

function stripHtml(html: string): string {
  return html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export const payloadAdminEmailAdapter: EmailAdapter = () => ({
  name: "vandrouka-admin-email-bridge",
  defaultFromAddress: process.env.GMAIL_SENDER_EMAIL?.trim() || "noreply@beltripplanner.com",
  defaultFromName: "BELTRIP Admin",
  sendEmail: async (message) => {
    const to = address(message.to);
    const subject = asText(message.subject);
    const html = asText(message.html);
    const text = asText(message.text) || stripHtml(html);
    const token = process.env.SERVICE_TOKEN?.trim();
    const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
    if (!token) throw new Error("SERVICE_TOKEN is required for Payload admin email");

    const response = await fetch(`${getBackendApiUrl()}/internal/payload-admin/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-service-token": token, "x-admin-origin": origin },
      body: JSON.stringify({ purpose: "payload-admin-password-reset", to, subject, text, html }),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Payload admin email bridge failed (${response.status})`);
    return response.json();
  },
});
