import nextEnv from "@next/env";
import { getPayload } from "payload";

nextEnv.loadEnvConfig(process.cwd());

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

async function createAdmin() {
  const { default: config } = await import("../payload.config");
  const email = requiredEnv("ADMIN_EMAIL");
  const password = requiredEnv("ADMIN_PASSWORD");
  const name = requiredEnv("ADMIN_NAME");

  const payload = await getPayload({ config });

  const existing = await payload.find({
    collection: "admin-users",
    where: { email: { equals: email } },
    limit: 1,
  });

  if (existing.totalDocs > 0) {
    console.log(`Admin user already exists: ${email}`);
    return;
  }

  const admin = await payload.create({
    collection: "admin-users",
    data: {
      email,
      password,
      name,
      role: "superadmin",
    },
  });

  console.log(`Admin user created: ${email}`);
  console.log(`Role: superadmin`);
  console.log(`ID: ${admin.id}`);
}

createAdmin().then(() => process.exit(0)).catch((err) => {
  console.error("Failed to create admin user:", err);
  process.exit(1);
});
