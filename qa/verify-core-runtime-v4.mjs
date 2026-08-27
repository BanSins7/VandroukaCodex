import fs from "node:fs";
import assert from "node:assert/strict";

let passed = 0;
function read(file) { return fs.readFileSync(file, "utf8"); }
function check(label, condition) {
  assert.ok(condition, label);
  passed += 1;
  console.log(`[core-v4] PASS ${label}`);
}

const index = read("server/src/index.ts");
const env = read("server/src/env.ts");
const devUser = read("server/src/seeds/devUser.ts");
const migrate = read("server/src/db/migrate.ts");
const pool = read("server/src/db/pool.ts");
const wsHandlers = read("server/src/ws/handlers.ts");
const tripRoutes = read("server/src/trips/routes/index.ts");
const tasks = read("server/src/trips/routes/tasks.ts");
const bookings = read("server/src/trips/routes/bookings.ts");
const polls = read("server/src/trips/routes/polls.ts");
const chat = read("server/src/trips/routes/chat.ts");
const friends = read("server/src/friends/routes.ts");
const profile = read("server/src/profile/routes.ts");
const auth = read("server/src/auth/routes.ts");
const uploads = read("server/src/routes/uploads.ts");
const deploy = read("server/src/routes/deploy.ts");
const publicCms = read("server/src/routes/publicCms.ts");
const session = read("client/src/app/api/auth/session/route.ts");
const devAuth = read("client/src/lib/devAuth.ts");
const authStore = read("client/src/store/authStore.ts");
const profileScreen = read("client/src/screens/ProfileScreen.tsx");
const routeView = read("client/src/components/trip-workspace/TripRouteView.tsx");

check("production dev seed disabled by runtime gate", index.includes("devSeedEnabled") && index.includes('runtimeMode !== "production"'));
check("developer seed requires explicit opt-in", devUser.includes('ENABLE_DEV_USER_SEED !== "true"'));
check("developer seed has no embedded real account password", !devUser.includes("demo1234") && !devUser.includes("bazykserafim"));
check("production rejects temporary email verification bypass", env.includes("EMAIL_VERIFICATION_TEMPORARY_BYPASS must be false in production"));
check("production rejects dev seed opt-in", env.includes("ENABLE_DEV_USER_SEED must be false in production"));

check("migrations use one PoolClient", migrate.includes("applyMigration(client: DbClient") && migrate.includes("const client = await pool.connect()"));
check("migration transaction statements use same client", migrate.includes('await client.query("BEGIN")') && migrate.includes('await client.query("COMMIT")') && migrate.includes('await client.query("ROLLBACK")'));
check("migration runner has advisory lock", migrate.includes("pg_advisory_lock") && migrate.includes("pg_advisory_unlock"));
check("DB pool max is configurable", pool.includes('DB_POOL_MAX') && pool.includes('DB_POOL_IDLE_TIMEOUT_MS') && pool.includes('DB_POOL_CONNECTION_TIMEOUT_MS'));

check("websocket payload is bounded", index.includes("maxPayload: 64 * 1024"));
check("websocket upgrade DB failure is handled", index.includes("upgrade authorization failed") && index.includes("503 Service Unavailable"));
check("websocket idle membership polling defaults to 30s", wsHandlers.includes('WS_MEMBERSHIP_RECHECK_MS') && wsHandlers.includes('30_000'));
check("websocket location coordinates are bounded", wsHandlers.includes("lat >= -90") && wsHandlers.includes("lng >= -180") && wsHandlers.includes("lng <= 180"));

check("trip dates can be explicitly cleared", tripRoutes.includes("startDate !== undefined") && tripRoutes.includes("CASE WHEN $4::boolean") && tripRoutes.includes("endDate !== undefined"));
check("task assignee can be explicitly cleared", tasks.includes("assigneeSpecified") && tasks.includes("CASE WHEN $3::boolean THEN $4 ELSE assignee_id END"));
check("task assignee must be a trip participant", tasks.includes("TASK_ASSIGNEE_NOT_IN_TRIP") && tasks.includes("isTripParticipant"));
check("confirmed booking create broadcasts booking update", bookings.includes('createdStatus === "confirmed"') && bookings.includes('hub.broadcast(tripId, { type: "booking_updated" })'));
check("confirmed booking edits resync budget mirror", bookings.includes('if (oldStatus === "confirmed")') && bookings.includes("removeBookingBudgetExpense") && bookings.includes("syncConfirmedBookingToBudget"));
check("confirmed to non-confirmed removes budget mirror", bookings.includes('oldStatus === "confirmed" && newStatus !== "confirmed"'));

check("poll voting locks message row", polls.includes("FOR UPDATE") && polls.includes("withTransaction"));
check("chat reactions lock message row", chat.includes("FOR UPDATE") && chat.includes("withTransaction"));
check("friend delete uses affected-row count", friends.includes("const affected = await execute") && friends.includes("affected === 0"));

check("profile email validation uses zod email", profile.includes('z.string().trim().email().safeParse'));
check("profile email change resets verification", profile.includes("emailChanged") && profile.includes("is_verified = CASE WHEN $13::boolean THEN false"));
check("profile email change deletes old verification challenges", profile.includes("DELETE FROM email_verification_challenges WHERE user_id = $1"));
check("client immediately reflects email verification reset", profileScreen.includes("response.security?.emailVerified") && profileScreen.includes("isVerified:"));
check("forgot password email lookup is case-insensitive", auth.includes('SELECT id, email FROM users WHERE lower(email) = $1'));
check("reset password minimum is 8", auth.includes('const resetPasswordSchema') && auth.includes('password: z.string().min(8)'));
check("change password minimum is 8", auth.includes('const changePasswordSchema') && auth.includes('newPassword: z.string().min(8)'));
check("OAuth email lookup is case-insensitive", auth.includes('SELECT * FROM users WHERE lower(email) = $1'));

check("avatar upload uses memory storage and Sharp decode", uploads.includes("multer.memoryStorage") && uploads.includes("sharp(req.file.buffer"));
check("avatar output is forced to webp", uploads.includes('.webp({ quality: 86 })') && uploads.includes('avatar-${uuid()}.webp'));
check("old local avatar is removed after replacement", uploads.includes("previousPath") && uploads.includes("fs.promises.unlink(previousPath)"));
check("client avatar upload retries after token refresh", authStore.includes("res.status === 401 && await tryRefreshTokens()"));

check("public CMS rejects protocol-relative paths", publicCms.includes('!value.startsWith("//")'));
check("deploy webhook fields are not shell-interpolated", deploy.includes('spawn("bash", [DEPLOY_SCRIPT_PATH]') && !deploy.includes("const deployCommand"));
check("deploy stdout and stderr are captured", deploy.includes('stdio: ["ignore", "pipe", "pipe"]') && deploy.includes("child.stdout?.pipe(logStream"));
check("production 500 hides internal error messages", index.includes('production ? "Internal server error"'));

check("session route first reuses access cookie", session.includes("ACCESS_COOKIE") && session.indexOf("fetchUser(currentAccess)") < session.indexOf("refreshOnce(refreshToken)"));
check("session refresh is coalesced per refresh token", session.includes("refreshInFlight") && session.includes("const existing = refreshInFlight.get(refreshToken)"));
check("session transient backend failure does not clear cookies", session.includes("return unavailable()") && session.includes("temporary backend/network problem must not erase valid browser cookies"));
check("dev auth is disabled by default", devAuth.includes('NEXT_PUBLIC_ENABLE_DEV_AUTH === "true"') && !devAuth.includes("demo1234"));

check("participant transport editor is mounted in route view", routeView.includes("<ParticipantTransportPanel") && routeView.includes("onSnapshot={setParticipantSnapshot}"));
check("authenticated route does not render a fake shared origin", routeView.includes("if (!isGuest || !departure?.label?.trim()) return null"));
check("2FA runtime remains absent", !fs.existsSync("client/src/app/api/admin/2fa") && !fs.existsSync("client/src/lib/server/totp.ts"));

check("k6 500-user load test exists", fs.existsSync("qa/load/k6-platform-500.js") && read("qa/load/k6-platform-500.js").includes("positiveInt(__ENV.MAX_USERS, 500)"));
check("load test has 5xx and p95/p99 thresholds", read("qa/load/k6-platform-500.js").includes("server_5xx") && read("qa/load/k6-platform-500.js").includes("p(95)<2000") && read("qa/load/k6-platform-500.js").includes("p(99)<5000"));
check("load test can exercise authenticated reads", read("qa/load/k6-platform-500.js").includes("AUTH_USERS_FILE") && read("qa/load/k6-platform-500.js").includes("/api/profile"));
check("load test can exercise real websocket connections", read("qa/load/k6-platform-500.js").includes("ws.connect") && read("qa/load/k6-platform-500.js").includes("WS_USERS"));
check("local and VPS runners exist", fs.existsSync("qa/load/run-500-users.ps1") && fs.existsSync("qa/load/run-500-users.sh") && fs.existsSync("qa/load/watch-vps.sh"));

console.log(`[core-v4] PASS ${passed}/${passed}`);
