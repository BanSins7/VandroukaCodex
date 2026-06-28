export function requireServerEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`[env] ${name} is required`);
  }
  return value;
}

export function getOptionalEnv(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

export function requireOneOfEnv(names: string[]): string {
  for (const name of names) {
    const value = getOptionalEnv(name);
    if (value) return value;
  }
  throw new Error(`[env] one of ${names.join(", ")} is required`);
}
