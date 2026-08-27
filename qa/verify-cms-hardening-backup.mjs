import fs from "node:fs";

let passed = 0;
const checks = [];

function text(file) {
  return fs.readFileSync(file, "utf8");
}
function check(name, condition) {
  if (!condition) throw new Error(`[cms-hardening] FAIL: ${name}`);
  passed += 1;
  checks.push(name);
  console.log(`[cms-hardening] OK ${name}`);
}

const pages = text("client/src/payload/collections/Pages.ts");
const blocks = text("client/src/payload/collections/PageBlocks.ts");
const events = text("client/src/payload/collections/LandingEvents.ts");
const media = text("client/src/payload/collections/Media.ts");
const blog = text("client/src/payload/collections/BlogPosts.ts");
const middleware = text("client/src/middleware.ts");
const urlPolicy = text("client/src/lib/cmsUrl.ts");
const backup = text("server/scripts/backupDatabase.ts");
const deploy = text("deploy.sh");

check("public page API moved away from Payload /api/pages/:id", !fs.existsSync("client/src/app/api/pages/[slug]/route.ts") && fs.existsSync("client/src/app/api/cms/pages/[slug]/route.ts"));
check("public page client uses /api/cms/pages", text("client/src/lib/useCmsPage.ts").includes("/api/cms/pages/"));
check("Pages partial updates merge originalDoc", pages.includes("originalDoc") && pages.includes("page_key"));
check("PageBlocks partial updates merge originalDoc", blocks.includes("originalDoc") && blocks.includes("validateCmsRichTextLinks"));
check("Events partial updates merge originalDoc", events.includes("originalDoc") && events.includes("Перед публикацией событие должно иметь статус"));
check("Media partial updates and rights gate", media.includes("originalDoc") && media.includes("Нельзя публиковать медиа") && media.includes("rightsStatus === \"licensed\""));
check("Blog partial updates preserve derived fields", blog.includes("originalDoc") && blog.includes("contentChanged") && blog.includes("readingTimeProvided"));
check("CMS URL policy rejects protocol-relative/javascript paths", urlPolicy.includes("href.startsWith(\"//\")") && urlPolicy.includes("isSafeCmsActionHref"));
check("Rich text renderer sanitizes CMS links", text("client/src/components/pages/CmsRichText.tsx").includes("normalizeSafeCmsActionHref"));
check("Site content public API sanitizes links/assets", text("client/src/app/api/cms/site-content/route.ts").includes("normalizeSafeCmsActionHref") && text("client/src/app/api/cms/site-content/route.ts").includes("normalizeSafeCmsPublicAssetUrl"));
check("Payload production secrets are mandatory", text("client/src/payload/payload.config.ts").includes("PAYLOAD_SECRET is required in production") && text("client/src/payload/payload.config.ts").includes("DATABASE_URL is required in production"));
check("Admin IP allowlist covers admin and Payload APIs", middleware.includes("isAdminSecuritySurface") && middleware.includes("isPayloadApi") && middleware.includes("ADMIN_ALLOWED_IPS"));
check("Admin IP middleware gate enabled", middleware.includes("adminIpAllowed") && middleware.includes("ADMIN_ALLOWED_IPS") && middleware.includes("isAdminSecuritySurface"));
check("2FA middleware gate absent by product decision", !middleware.includes("verifyAdminTwoFactorCookie") && !middleware.includes("ADMIN_2FA_COOKIE_NAME"));
check("2FA endpoint implementation absent", !fs.existsSync("client/src/app/api/admin/2fa/status/route.ts") && !fs.existsSync("client/src/lib/server/totp.ts") && !fs.existsSync("client/src/lib/adminTwoFactorCookie.ts"));
check("Admin user schema contains no TOTP fields", !text("client/src/payload/collections/AdminUsers.ts").includes("totp_secret") && !text("client/src/payload/collections/AdminUsers.ts").includes("totp_enabled"));
check("Legacy 2FA database columns are removed by forward migration", text("client/src/payload/migrations/20260825_120000_remove_legacy_2fa.ts").includes("DROP COLUMN IF EXISTS \"totp_enabled\"") && text("client/src/payload/migrations/index.ts").includes("20260825_120000_remove_legacy_2fa"));
check("Audit table compatibility migration exists", fs.existsSync("server/migrations/053_cms_hardening_audit.sql") && text("server/migrations/053_cms_hardening_audit.sql").includes("admin_audit_log"));
check("Backup is custom pg_dump and verifies with pg_restore", backup.includes("--format=custom") && backup.includes("--list") && backup.includes("sha256"));
check("Backup excludes RAG data only by table data", backup.includes("public.knowledge_chunks") && backup.includes("--exclude-table-data="));
check("Backup retention/offsite controls exist", backup.includes("DB_BACKUP_RETENTION_DAYS") && backup.includes("DB_BACKUP_OFFSITE_DIR") && backup.includes("DB_BACKUP_REQUIRE_OFFSITE"));
check("Local Docker backup helper excludes RAG data and verifies dump", text("scripts/backup-local-db.ps1").includes("--exclude-table-data=public.knowledge_chunks") && text("scripts/backup-local-db.ps1").includes("pg_restore --list"));
check("Daily persistent systemd timer exists", text("ops/systemd/vandrouka-db-backup.timer").includes("OnCalendar=*-*-* 03:20:00") && text("ops/systemd/vandrouka-db-backup.timer").includes("Persistent=true"));
check("Deploy backs up before SQL migrations", deploy.indexOf("npm run backup:db") >= 0 && deploy.indexOf("npm run backup:db") < deploy.indexOf("npm run migrate"));
check("Deploy installs backup timer", deploy.includes("install-db-backup-timer.sh"));
check("Known TypeScript cast fixes retained", text("client/src/lib/seo.ts").includes("as unknown as Record<string, unknown>") && text("client/src/app/api/cms/pages/[slug]/route.ts").includes("as unknown as Record<string, unknown>"));
check("Known SCSS token build fix retained", !text("client/src/components/pages/PublicPage.module.scss").includes("$space-18"));
check("Payload email fallback no longer uses unrelated Gmail", !text("client/src/payload/emailAdapter.ts").includes("spotifayfree999") && text("client/src/payload/emailAdapter.ts").includes("noreply@beltripplanner.com"));

check("Catalog admin supports column filters", text("client/src/payload/components/ResourceBrowser.tsx").includes("Фильтры каталога") && text("client/src/app/api/admin/resources/[resource]/route.ts").includes("catalogConditions") && text("client/src/app/api/admin/resources/[resource]/route.ts").includes("photo_candidates"));
check("CMS bootstrap sync covers legacy blog/media/page drafts", text("client/src/payload/scripts/sync-site-content.ts").includes("syncLegacyBlog") && text("client/src/payload/scripts/sync-site-content.ts").includes("mediaSeeds") && text("client/src/payload/scripts/sync-site-content.ts").includes("pageSeeds"));
check("Site link order field is understandable", text("client/src/payload/collections/SiteLinks.ts").includes("Порядок отображения") && text("client/src/payload/collections/SiteLinks.ts").includes("Меньшее число показывается раньше"));
check("Admin BELTRIP logo is readable", text("client/src/payload/styles/admin.css").includes("width: 156px") && text("client/src/payload/styles/admin.css").includes("width: 76px"));
check("Landing hero has image fallback when configured video is unavailable", text("client/src/landing/components/Hero.tsx").includes("videoFailed") && text("client/src/landing/components/Hero.tsx").includes("belarus-lakes-hero.png"));

console.log(`[cms-hardening] PASS ${passed}/${checks.length}`);
