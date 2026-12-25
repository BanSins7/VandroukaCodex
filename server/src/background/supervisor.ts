import { fork, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";

const MIN_RESTART_MS = 1_000;
const MAX_RESTART_MS = 60_000;
/** A worker that lived this long is considered healthy, so the back-off starts over. */
const HEALTHY_AFTER_MS = 60_000;

/**
 * Runs the background worker next to the web process, in its own process and
 * memory. Set BACKGROUND_WORKER=external when it is started separately with
 * `npm run start:worker`.
 */
export function startBackgroundWorker(): { stop: () => void } {
  if (process.env.BACKGROUND_WORKER === "external") {
    console.log("[worker] managed externally (BACKGROUND_WORKER=external)");
    return { stop: () => undefined };
  }

  const extension = import.meta.url.endsWith(".ts") ? "ts" : "js";
  const entry = fileURLToPath(new URL(`../worker.${extension}`, import.meta.url));
  let child: ChildProcess | null = null;
  let restartTimer: NodeJS.Timeout | null = null;
  let restartDelay = MIN_RESTART_MS;
  let stopped = false;

  const launch = () => {
    const startedAt = Date.now();
    const current = fork(entry, [], {
      execArgv: process.execArgv.filter((arg) => !arg.startsWith("--inspect")),
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    child = current;
    let ended = false;
    const onEnd = (reason: string) => {
      if (ended) return;
      ended = true;
      if (child === current) child = null;
      if (stopped) return;
      if (Date.now() - startedAt >= HEALTHY_AFTER_MS) restartDelay = MIN_RESTART_MS;
      console.error(`[worker] stopped (${reason}); restarting in ${restartDelay} ms`);
      restartTimer = setTimeout(launch, restartDelay);
      restartTimer.unref();
      restartDelay = Math.min(restartDelay * 2, MAX_RESTART_MS);
    };
    current.on("error", (err) => onEnd(err.message));
    current.on("exit", (code, signal) => onEnd(signal ?? `code ${code}`));
  };
  launch();

  return {
    stop: () => {
      stopped = true;
      if (restartTimer) clearTimeout(restartTimer);
      child?.kill("SIGTERM");
    },
  };
}
