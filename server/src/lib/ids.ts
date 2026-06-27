import { randomUUID, randomBytes } from "node:crypto";

export function uuid(): string {
  return randomUUID();
}

export function token(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}
