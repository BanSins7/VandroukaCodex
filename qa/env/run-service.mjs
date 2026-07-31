import { spawn } from "node:child_process";
import path from "node:path";
import { loadRuntimeEnv, repoRoot } from "./runtime.mjs";

const service = process.argv[2];
const runtime = loadRuntimeEnv(true);
const npm = process.platform === "win32" ? "cmd.exe" : "npm";
const npmArgs = (value) => process.platform === "win32" ? ["/d", "/s", "/c", value] : value.split(" ");
const definitions = {
  fake: { command: process.execPath, args: [path.join(repoRoot, "qa", "fake-services.mjs")], cwd: repoRoot },
  api: { command: npm, args: npmArgs("npm run dev"), cwd: path.join(repoRoot, "server") },
  client: { command: npm, args: npmArgs("npm run dev -- --port 3100 --hostname 127.0.0.1"), cwd: path.join(repoRoot, "client") },
  landing: { command: npm, args: npmArgs("npm run dev -- --port 5174 --host 127.0.0.1"), cwd: path.join(repoRoot, "server", "landing") },
};

const definition = definitions[service];
if (!definition) throw new Error(`Unknown QA service: ${service}`);
const child = spawn(definition.command, definition.args, {
  cwd: definition.cwd,
  env: { ...process.env, ...runtime, APP_ENV: "qa", NODE_ENV: "development" },
  stdio: "inherit",
  windowsHide: true,
});

const stop = () => { if (!child.killed) child.kill("SIGTERM"); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
