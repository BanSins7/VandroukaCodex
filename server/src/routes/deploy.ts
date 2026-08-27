import { Router, type Request, type Response } from "express";
import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const deployRouter = Router();

const DEPLOY_SECRET = process.env.DEPLOY_SECRET ?? "";
const DEPLOY_DIR = process.env.DEPLOY_DIR ?? "/var/www/vandrouka-git";
const DEPLOY_SCRIPT_PATH = process.env.DEPLOY_SCRIPT_PATH ?? path.join(DEPLOY_DIR, "deploy.sh");
const DEPLOY_LOG_PATH = process.env.DEPLOY_LOG_PATH ?? "/tmp/vandrouka-deploy.log";
const DEPLOY_TIMEOUT_MS = Number(process.env.DEPLOY_TIMEOUT_MS ?? 900_000);

if (!DEPLOY_SECRET) {
  console.warn(
    "[deploy] DEPLOY_SECRET is not set — POST /api/deploy will refuse all requests"
  );
}

let deployInProgress = false;

function gitHash(): string {
  try {
    return execSync("git rev-parse --short HEAD", {
      encoding: "utf-8",
      timeout: 3000,
      cwd: DEPLOY_DIR,
    }).trim();
  } catch {
    try {
      return execSync("git rev-parse --short HEAD", {
        encoding: "utf-8",
        timeout: 3000,
      }).trim();
    } catch {
      return "dev";
    }
  }
}

deployRouter.post("/deploy", (req: Request, res: Response) => {
  const auth = req.headers["authorization"] ?? "";

  if (!DEPLOY_SECRET) {
    res.status(503).json({ code: "DEPLOY_NOT_CONFIGURED" });
    return;
  }

  if (auth !== `Bearer ${DEPLOY_SECRET}`) {
    res.status(401).json({ code: "DEPLOY_UNAUTHORIZED" });
    return;
  }

  if (deployInProgress) {
    res.status(409).json({ code: "DEPLOY_IN_PROGRESS", status: "running" });
    return;
  }

  const ref = typeof req.body?.ref === "string" ? req.body.ref : "";
  const branch = typeof req.body?.branch === "string" ? req.body.branch : "deploy";

  if (branch !== "deploy") {
    res.status(400).json({
      code: "DEPLOY_BRANCH_REFUSED",
      received: branch,
      expected: "deploy",
    });
    return;
  }

  deployInProgress = true;
  // Respond immediately; the deploy script will restart this server, which
  // kills the connection. That is expected and identical to the Navykus flow.
  res.status(202).json({ status: "deploy_started", ref, branch });

  console.log(`[deploy] webhook received branch=${branch} ref=${ref || "(none)"}`);
  console.log(`[deploy] script=${DEPLOY_SCRIPT_PATH} cwd=${DEPLOY_DIR} log=${DEPLOY_LOG_PATH}`);

  if (!fs.existsSync(DEPLOY_SCRIPT_PATH)) {
    deployInProgress = false;
    console.error(`[deploy] script not found at ${DEPLOY_SCRIPT_PATH}`);
    return;
  }

  let logStream: fs.WriteStream | undefined;
  try {
    logStream = fs.createWriteStream(DEPLOY_LOG_PATH, { flags: "w" });
    logStream.write(`=== [deploy] start ${new Date().toISOString()} ref=${ref || "(none)"} branch=${branch} ===\n`);
  } catch (err) {
    console.warn(
      `[deploy] cannot open log at ${DEPLOY_LOG_PATH}:`,
      err instanceof Error ? err.message : err
    );
  }

  // Execute the configured script directly. Webhook fields are passed only in
  // environment variables and never interpolated into a shell command.
  const child = spawn("bash", [DEPLOY_SCRIPT_PATH], {
    cwd: DEPLOY_DIR,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: DEPLOY_TIMEOUT_MS,
    env: {
      ...process.env,
      DEPLOY_REF: ref,
      DEPLOY_BRANCH: branch,
    },
  });

  child.stdout?.pipe(process.stdout);
  child.stderr?.pipe(process.stderr);
  if (logStream) {
    child.stdout?.pipe(logStream, { end: false });
    child.stderr?.pipe(logStream, { end: false });
  }

  child.on("error", (err) => {
    deployInProgress = false;
    console.error("[deploy] process error:", err.message);
    logStream?.write(`=== [deploy] process error ${err.message} ===\n`);
    logStream?.end();
  });

  child.on("exit", (code) => {
    deployInProgress = false;
    console.log(`[deploy] process exited with code ${code}`);
    if (code !== null && code !== 0) {
      console.error(`[deploy] deploy script reported failure (exit ${code})`);
    }
    logStream?.write(`=== [deploy] finish ${new Date().toISOString()} exit=${code ?? "signal"} ===\n`);
    logStream?.end();
  });
});

deployRouter.get("/deploy/log", (req: Request, res: Response) => {
  const auth = req.headers["authorization"] ?? "";
  if (!DEPLOY_SECRET || auth !== `Bearer ${DEPLOY_SECRET}`) {
    res.status(401).json({ code: "DEPLOY_UNAUTHORIZED" });
    return;
  }

  fs.promises
    .readFile(DEPLOY_LOG_PATH, "utf-8")
    .then((content) => {
      res.type("text/plain").send(content.slice(-30_000));
    })
    .catch(() => {
      res.type("text/plain").status(404).send("(no deploy log yet)");
    });
});

deployRouter.get("/deploy/status", (req: Request, res: Response) => {
  const auth = req.headers["authorization"] ?? "";
  if (!DEPLOY_SECRET || auth !== `Bearer ${DEPLOY_SECRET}`) {
    res.status(401).json({ code: "DEPLOY_UNAUTHORIZED" });
    return;
  }

  let pm2Apps: unknown = null;
  try {
    const raw = execSync("pm2 jlist 2>/dev/null", {
      encoding: "utf-8",
      timeout: 8000,
    });
    const apps = (JSON.parse(raw) as Array<{
      name?: string;
      pm2_env?: {
        status?: string;
        restart_time?: number;
        pm_cwd?: string;
        pm_exec_path?: string;
      };
    }>).map((p) => ({
      name: p.name,
      status: p.pm2_env?.status,
      restarts: p.pm2_env?.restart_time ?? 0,
      cwd: p.pm2_env?.pm_cwd,
      script: p.pm2_env?.pm_exec_path,
    }));
    pm2Apps = apps;
  } catch (err) {
    pm2Apps = { error: err instanceof Error ? err.message : String(err) };
  }

  res.json({
    deployInProgress,
    gitHash: gitHash(),
    deployDir: DEPLOY_DIR,
    deployScript: DEPLOY_SCRIPT_PATH,
    pm2: pm2Apps,
  });
});
