/**
 * Address used in links that leave the product (e-mails, invitations). It comes
 * from the configuration only: request headers are controlled by the sender.
 */
export function publicFrontendUrl(): string {
  return (
    process.env.PUBLIC_APP_URL?.trim() ||
    (process.env.NODE_ENV === "production"
      ? "https://beltripplanner.com"
      : process.env.FRONTEND_URL?.trim()) ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}
