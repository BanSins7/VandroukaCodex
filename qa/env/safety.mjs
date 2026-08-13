import path from "node:path";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const PRODUCTION_MARKERS = ["beltripplanner", "87.232.65.200", "/var/www/vandrouka"];

export function assertQaPort(value, label = "QA_DB_PORT") {
  const raw = String(value ?? "").trim();
  if (!/^\d+$/.test(raw)) throw new Error(`${label} must be an integer TCP port`);
  const port = Number(raw);
  if (port < 1024 || port > 65535) throw new Error(`${label} must be between 1024 and 65535`);
  return String(port);
}

export function assertQaDatabaseUrl(value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    throw new Error("QA_DATABASE_URL must be a valid PostgreSQL URL");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("QA_DATABASE_URL must use postgres:// or postgresql://");
  }
  const lowered = url.href.toLowerCase();
  if (PRODUCTION_MARKERS.some((marker) => lowered.includes(marker))) {
    throw new Error("Refusing production-like QA_DATABASE_URL");
  }
  if (!LOCAL_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(`QA database host must be local, received ${url.hostname}`);
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const user = decodeURIComponent(url.username);
  if (!/(^|[_-])qa($|[_-])/i.test(database)) {
    throw new Error(`QA database name must contain a qa segment, received ${database || "<empty>"}`);
  }
  if (!/(^|[_-])qa($|[_-])/i.test(user)) {
    throw new Error(`QA database user must contain a qa segment, received ${user || "<empty>"}`);
  }
  return { url, database, user };
}

export function assertQaServiceUrl(value, label, allowedProtocols = ["http:", "ws:"]) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    throw new Error(`${label} must be a valid URL`);
  }
  if (!allowedProtocols.includes(url.protocol)) {
    throw new Error(`${label} must use ${allowedProtocols.join(" or ")}`);
  }
  const lowered = url.href.toLowerCase();
  if (PRODUCTION_MARKERS.some((marker) => lowered.includes(marker)) || !LOCAL_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(`${label} must target localhost, received ${url.hostname}`);
  }
  return url.href.replace(/\/$/, "");
}

export function assertArtifactPath(root, candidate) {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  if (resolvedCandidate !== resolvedRoot && !resolvedCandidate.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`Artifact path escapes qa/artifacts: ${resolvedCandidate}`);
  }
  return resolvedCandidate;
}

export function redactDatabaseUrl(value) {
  const url = new URL(value);
  if (url.password) url.password = "***";
  return url.toString();
}
