import nextEnv from "@next/env";
import { getPayload } from "payload";

nextEnv.loadEnvConfig(process.cwd());

function argument(name: string): string | undefined {
  const prefix = `--${name}=`;
  const inline = process.argv.find((item) => item.startsWith(prefix));
  if (inline) return inline.slice(prefix.length).trim();
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1]?.trim() : undefined;
}

async function main() {
  const { default: config } = await import("../payload.config");
  const email = argument("email") || process.env.ADMIN_EMAIL?.trim();
  if (!email) throw new Error("Pass --email admin@example.com or set ADMIN_EMAIL");
  const payload = await getPayload({ config });
  const result = await payload.find({ collection: "admin-users", where: { email: { equals: email } }, limit: 1 });
  if (result.totalDocs !== 1) throw new Error("Admin account not found");
  await payload.forgotPassword({ collection: "admin-users", data: { email }, overrideAccess: true });
  console.log(`Password reset email sent to ${email}`);
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
