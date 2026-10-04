import { Router, type Request, type Response } from "express";
import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const deployRouter = Router();

const DEPLOY_SECRET = process.env.DEPLOY_SECRET ?? "";
const DEPLOY_DIR = process.env.DEPLOY_DIR ?? "/var/www/vandrouka-git";
const DEPLOY_STATE_DIR = process.env.DEPLOY_STATE_DIR ?? "/var/lib/vandrouka-deploy";
const STABLE_RUNNER = path.join(DEPLOY_STATE_DIR, "deploy-runner.sh");
const DEPLOY_SCRIPT_PATH =
  process.env.DEPLOY_SCRIPT_PATH ??
  (fs.existsSync(STABLE_RUNNER) ? STABLE_RUNNER : path.join(DEPLOY_DIR, "deploy.sh"));
const DEPLOY_LOG_PATH =
  process.env.DEPLOY_LOG_PATH ?? path.join(DEPLOY_STATE_DIR, "deploy.log");
const DEPLOY_STATE_PATH = path.join(DEPLOY_STATE_DIR, "status.json");
const DEPLOY_TIMEOUT_MS = Number(process.env.DEPLOY_TIMEOUT_MS ?? 1_800_000);
const DEPLOY_EXPECTED_REPO =
  process.env.DEPLOY_EXPECTED_REPO ?? "ChunChunMaruOfficial/vandrouka";

if (!DEPLOY_SECRET) {
  console.warn(
    "[deploy] DEPLOY_SECRET is not set — POST /api/deploy will refuse all requests",
  );
}

interface DeployState {
  status?: "queued" | "running" | "success" | "rolled_back" | "failed" | string;
  targetRef?: string | null;
  activeRef?: string | null;
  previousRef?: string | null;
  releaseDir?: string | null;
  runId?: string | null;
  message?: string | null;
  startedAt?: string | null;
  updatedAt?: string | null;
  finishedAt?: string | null;
}

function ensureStateDir() {
  fs.mkdirSync(DEPLOY_STATE_DIR, { recursive: true, mode: 0o700 });
}

function readDeployState(): DeployState | null {
  try {
    return JSON.parse(fs.readFileSync(DEPLOY_STATE_PATH, "utf8")) as DeployState;
  } catch {
    return null;
  }
}

function writeQueuedState(ref: string) {
  ensureStateDir();
  const now = new Date().toISOString();
  const value: DeployState = {
    status: "queued",
    targetRef: ref,
    activeRef: readDeployState()?.activeRef ?? null,
    previousRef: readDeployState()?.activeRef ?? null,
    releaseDir: null,
    runId: null,
    message: "accepted by deploy webhook",
    startedAt: now,
    updatedAt: now,
    finishedAt: null,
  };
  const tmp = `${DEPLOY_STATE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, DEPLOY_STATE_PATH);
}

function isRecentRunningState(state: DeployState | null): boolean {
  if (!state || !["queued", "running"].includes(String(state.status))) return false;
  const timestamp = Date.parse(String(state.updatedAt ?? state.startedAt ?? ""));
  if (!Number.isFinite(timestamp)) return true;
  return Date.now() - timestamp < DEPLOY_TIMEOUT_MS + 5 * 60_000;
}

function gitHash(): string {
  try {
    return execSync("git rev-parse --short HEAD", {
      encoding: "utf-8",
      timeout: 3000,
      cwd: DEPLOY_DIR,
    }).trim();
  } catch {
    return "unknown";
  }
}

function authorized(req: Request, res: Response): boolean {
  const auth = req.headers.authorization ?? "";
  if (!DEPLOY_SECRET) {
    res.status(503).json({ code: "DEPLOY_NOT_CONFIGURED" });
    return false;
  }
  if (auth !== `Bearer ${DEPLOY_SECRET}`) {
    res.status(401).json({ code: "DEPLOY_UNAUTHORIZED" });
    return false;
  }
  return true;
}

deployRouter.post("/deploy", (req: Request, res: Response) => {
  if (!authorized(req, res)) return;

  const ref = typeof req.body?.ref === "string" ? req.body.ref.trim() : "";
  const branch = typeof req.body?.branch === "string" ? req.body.branch.trim() : "";
  const repo = typeof req.body?.repo === "string" ? req.body.repo.trim() : "";

  if (branch !== "deploy") {
    res.status(400).json({ code: "DEPLOY_BRANCH_REFUSED", received: branch, expected: "deploy" });
    return;
  }
  if (repo !== DEPLOY_EXPECTED_REPO) {
    res.status(400).json({ code: "DEPLOY_REPO_REFUSED", received: repo, expected: DEPLOY_EXPECTED_REPO });
    return;
  }
  if (!/^[0-9a-fA-F]{40}$/.test(ref)) {
    res.status(400).json({ code: "DEPLOY_REF_INVALID" });
    return;
  }

  const state = readDeployState();
  if (isRecentRunningState(state)) {
    res.status(409).json({ code: "DEPLOY_IN_PROGRESS", state });
    return;
  }

  if (!fs.existsSync(DEPLOY_SCRIPT_PATH)) {
    res.status(503).json({ code: "DEPLOY_SCRIPT_MISSING", path: DEPLOY_SCRIPT_PATH });
    return;
  }

  ensureStateDir();
  writeQueuedState(ref);

  let logFd: number | undefined;
  try {
    logFd = fs.openSync(DEPLOY_LOG_PATH, "w", 0o600);
    fs.writeSync(logFd, `=== deploy accepted ${new Date().toISOString()} ref=${ref} repo=${repo} ===\n`);

    const timeoutSeconds = Math.max(60, Math.ceil(DEPLOY_TIMEOUT_MS / 1000));
    const child = spawn(
      "timeout",
      ["--signal=TERM", `${timeoutSeconds}s`, "bash", DEPLOY_SCRIPT_PATH],
      {
        cwd: DEPLOY_DIR,
        detached: true,
        stdio: ["ignore", logFd, logFd],
        env: {
          ...process.env,
          DEPLOY_REF: ref,
          DEPLOY_BRANCH: branch,
          DEPLOY_REPO: repo,
          DEPLOY_STATE_DIR,
        },
      },
    );

    child.unref();
    fs.closeSync(logFd);
    logFd = undefined;

    console.log(`[deploy] detached deploy pid=${child.pid ?? "unknown"} ref=${ref}`);
    res.status(202).json({ status: "deploy_queued", ref, branch, repo });
  } catch (error) {
    if (logFd !== undefined) fs.closeSync(logFd);
    const message = error instanceof Error ? error.message : String(error);
    console.error("[deploy] failed to start detached deploy:", message);
    const failed: DeployState = {
      ...readDeployState(),
      status: "failed",
      targetRef: ref,
      message: `failed to start deploy: ${message}`,
      updatedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    };
    fs.writeFileSync(DEPLOY_STATE_PATH, `${JSON.stringify(failed, null, 2)}\n`, { mode: 0o600 });
    res.status(500).json({ code: "DEPLOY_START_FAILED" });
  }
});

deployRouter.get("/deploy/log", (req: Request, res: Response) => {
  if (!authorized(req, res)) return;
  fs.promises
    .readFile(DEPLOY_LOG_PATH, "utf8")
    .then((content) => res.type("text/plain").send(content.slice(-60_000)))
    .catch(() => res.type("text/plain").status(404).send("(no deploy log yet)"));
});

deployRouter.get("/deploy/status", (req: Request, res: Response) => {
  if (!authorized(req, res)) return;

  let pm2Apps: unknown = null;
  try {
    const raw = execSync("pm2 jlist 2>/dev/null", { encoding: "utf8", timeout: 8000 });
    pm2Apps = (JSON.parse(raw) as Array<{
      name?: string;
      pm2_env?: { status?: string; restart_time?: number; pm_cwd?: string; pm_exec_path?: string };
    }>).map((p) => ({
      name: p.name,
      status: p.pm2_env?.status,
      restarts: p.pm2_env?.restart_time ?? 0,
      cwd: p.pm2_env?.pm_cwd,
      script: p.pm2_env?.pm_exec_path,
    }));
  } catch (error) {
    pm2Apps = { error: error instanceof Error ? error.message : String(error) };
  }

  res.json({
    state: readDeployState(),
    gitHash: gitHash(),
    deployDir: DEPLOY_DIR,
    deployScript: DEPLOY_SCRIPT_PATH,
    expectedRepo: DEPLOY_EXPECTED_REPO,
    pm2: pm2Apps,
  });
});
