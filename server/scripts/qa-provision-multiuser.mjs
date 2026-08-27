import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";

const { Pool } = pg;

function arg(name, fallback = undefined) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function intArg(name, fallback) {
  const value = Number(arg(name, fallback));
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer`);
  return value;
}

function loadEnv() {
  const explicit = arg("env-file");
  const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
  const candidate = explicit || (mode === "production" ? ".env.production" : ".env.local");
  const envPath = path.resolve(process.cwd(), candidate);
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
    return envPath;
  }
  dotenv.config({ override: false });
  return path.resolve(process.cwd(), ".env");
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`[qa-load] ${name} is required`);
  return value;
}

function safeDbLabel(connectionString) {
  try {
    const u = new URL(connectionString);
    return `${u.hostname}:${u.port || "5432"}/${u.pathname.replace(/^\//, "")}`;
  } catch {
    return "(DATABASE_URL configured)";
  }
}

function registrationDefaults(name, email, avatar) {
  return {
    profile_json: { cover: "", bio: "", homeCity: "", language: "", timezone: "", name, email, avatar },
    notifications_json: { email: false, push: false, tripReminders: false, friendInvites: false, alesyaSuggestions: false },
    privacy_json: { profileVisibility: "Friends", sharedTripsVisibility: "Invite-only", friendDiscovery: false, analytics: false },
    billing_json: { tier: "FREE", paymentMethod: "", invoices: [] },
    security_json: { googleConnected: false, sessions: [] },
  };
}

function defaultTripCreationState() {
  return {
    onboardingCompleted: false,
    step: "placeholder",
    tripType: null,
    selectedFriends: [],
    emailInvites: [],
    budgetMode: "use-budget",
    budgetAmount: 3500,
    budgetCurrency: "BYN",
    budgetAllocation: { transport: 30, stay: 45, food: 15, fun: 10 },
    departureLocation: { label: "Minsk, Belarus", city: "Minsk", country: "Belarus", source: "default" },
    selectedTripGoal: "culture",
    selectedTripGoals: ["culture"],
    customTripGoal: "",
    travelDates: { departureDate: "auto +7 days", returnDate: "auto +14 days", flexibleDates: false },
    routePlanning: {
      routeInitialized: false,
      selectedRouteStops: [],
      servicePlaceIds: [],
      recommendedPlaceIds: [],
      selectedPlaceModalId: null,
      lastAlesyaQuery: "",
    },
    transport: { preferredTransport: "car", segments: [] },
  };
}

const envPath = loadEnv();
const usersCount = intArg("users", 500);
const groupSize = intArg("group-size", 5);
if (groupSize > 8) throw new Error("--group-size cannot exceed product group limit 8");
if (usersCount % groupSize !== 0) throw new Error("--users must be divisible by --group-size");

if (process.env.QA_LOAD_CONFIRM !== "YES") {
  throw new Error("Refusing to mutate DB. Set QA_LOAD_CONFIRM=YES for this provisioning command.");
}

const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
if (mode === "production" && process.env.QA_LOAD_ALLOW_PROD !== "YES") {
  throw new Error("Production mode detected. Refusing QA fixture creation unless QA_LOAD_ALLOW_PROD=YES is explicitly set.");
}

const databaseUrl = requireEnv("DATABASE_URL");
const jwtSecret = requireEnv("JWT_SECRET");
const accessTtl = process.env.JWT_ACCESS_TTL || "15m";
const pool = new Pool({ connectionString: databaseUrl, max: 5 });

const runId = `qa500-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`;
const outPath = path.resolve(process.cwd(), arg("out", "../qa/load/auth-users.multi.local.json"));
const passwordHash = bcrypt.hashSync(crypto.randomBytes(32).toString("hex"), 10);

const fixtures = [];
const client = await pool.connect();

try {
  console.log(`[qa-load] env=${envPath}`);
  console.log(`[qa-load] db=${safeDbLabel(databaseUrl)}`);
  console.log(`[qa-load] runId=${runId} users=${usersCount} groups=${usersCount / groupSize} groupSize=${groupSize}`);

  await client.query("BEGIN");

  for (let groupIndex = 0; groupIndex < usersCount / groupSize; groupIndex += 1) {
    const tripId = crypto.randomUUID();
    const ownerId = crypto.randomUUID();
    const groupMembers = [];

    for (let memberIndex = 0; memberIndex < groupSize; memberIndex += 1) {
      const ordinal = groupIndex * groupSize + memberIndex + 1;
      const userId = memberIndex === 0 ? ownerId : crypto.randomUUID();
      const email = `${runId}-${String(ordinal).padStart(4, "0")}@loadtest.invalid`;
      const name = `QA Load ${String(ordinal).padStart(4, "0")}`;
      const avatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(email)}`;
      const defaults = registrationDefaults(name, email, avatar);

      await client.query(
        `INSERT INTO users (
           id, email, password_hash, name, avatar, is_verified,
           profile_json, notifications_json, privacy_json, billing_json, security_json,
           profile_complete, onboarding_step, qa_paid_override, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,true,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,false,0,true,now(),now())`,
        [
          userId,
          email,
          passwordHash,
          name,
          avatar,
          JSON.stringify(defaults.profile_json),
          JSON.stringify(defaults.notifications_json),
          JSON.stringify(defaults.privacy_json),
          JSON.stringify(defaults.billing_json),
          JSON.stringify(defaults.security_json),
        ]
      );

      groupMembers.push({ userId, email, name, memberIndex, ordinal });
    }

    const owner = groupMembers[0];
    await client.query(
      `INSERT INTO trips (
         id, owner_id, name, description, note, total_budget, group_status,
         created_at, updated_at, creation_state_json
       ) VALUES ($1,$2,$3,$4,'',0,'active',now(),now(),$5::jsonb)`,
      [
        tripId,
        owner.userId,
        `QA LOAD ${runId} group ${String(groupIndex + 1).padStart(3, "0")}`,
        "Temporary multi-user/write load-test fixture",
        JSON.stringify(defaultTripCreationState()),
      ]
    );

    for (const member of groupMembers) {
      await client.query(
        `INSERT INTO trip_members (trip_id, user_id, role, joined_at, status)
         VALUES ($1,$2,$3,now(),'ready')`,
        [tripId, member.userId, member.memberIndex === 0 ? "organizer" : "member"]
      );
    }

    const seedMessageId = crypto.randomUUID();
    await client.query(
      `INSERT INTO messages (
         id, trip_id, user_id, user_name, user_avatar, text, type, author_role,
         reactions_json, attachments_json, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'user','organizer','[]','[]',now())`,
      [
        seedMessageId,
        tripId,
        owner.userId,
        owner.name,
        `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(owner.email)}`,
        `QA shared reaction seed ${runId}`,
      ]
    );

    const seedPollId = crypto.randomUUID();
    const optionA = crypto.randomUUID();
    const optionB = crypto.randomUUID();
    const poll = {
      question: `QA contention poll ${runId}`,
      options: [
        { id: optionA, text: "A", voterIds: [] },
        { id: optionB, text: "B", voterIds: [] },
      ],
    };
    await client.query(
      `INSERT INTO messages (
         id, trip_id, user_id, user_name, user_avatar, text, type, author_role,
         reactions_json, poll_json, attachments_json, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'poll','organizer','[]',$7::jsonb,'[]',now())`,
      [
        seedPollId,
        tripId,
        owner.userId,
        owner.name,
        `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(owner.email)}`,
        poll.question,
        JSON.stringify(poll),
      ]
    );

    const seedTaskId = crypto.randomUUID();
    await client.query(
      `INSERT INTO tasks (
         id, trip_id, title, description, assignee_id, assignee_name,
         created_by, completed, position, created_at, updated_at
       ) VALUES ($1,$2,$3,'',NULL,NULL,$4,false,1,now(),now())`,
      [seedTaskId, tripId, `QA shared task ${runId}`, owner.userId]
    );

    for (const member of groupMembers) {
      const accessToken = jwt.sign(
        { sub: member.userId, email: member.email, name: member.name },
        jwtSecret,
        { expiresIn: accessTtl }
      );
      fixtures.push({
        runId,
        userId: member.userId,
        email: member.email,
        name: member.name,
        accessToken,
        tripId,
        groupIndex,
        memberIndex: member.memberIndex,
        seedMessageId,
        seedPollId,
        pollOptionIds: [optionA, optionB],
        seedTaskId,
      });
    }
  }

  await client.query("COMMIT");

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(fixtures, null, 2), { encoding: "utf8" });

  console.log(`[qa-load] created ${fixtures.length} users in ${fixtures.length / groupSize} isolated groups`);
  console.log(`[qa-load] fixture=${outPath}`);
  console.log("[qa-load] IMPORTANT: fixture contains bearer tokens; do not commit or share it.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  client.release();
  await pool.end();
}
