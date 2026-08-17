import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file) => fs.existsSync(path.join(root, file));
let passed = 0;
let failed = 0;

function check(name, ok, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const routes = read("server/src/trips/routes/index.ts");
const share = read("server/src/trips/shareService.ts");
const pdf = read("client/src/lib/pdfExport.ts");
const qr = read("client/src/components/QRModal.tsx");
const pages = read("client/src/payload/collections/Pages.ts");
const pageApi = read("client/src/app/api/pages/[slug]/route.ts");
const seo = read("client/src/lib/seo.ts");
const landingHeader = read("client/src/landing/components/Header.tsx");

check("read-only share migration exists", exists("server/migrations/047_trip_readonly_share_links.sql"));
check("public shared-trip GET is mounted", routes.includes('get("/shared/:token"'));
check("authenticated share-link POST is mounted", routes.includes('post("/:tripId/share-link"'));
check("share tokens are SHA-256 hashed", share.includes('createHash("sha256")'));
check("shared payload does not expose budget or chat", !share.includes("participant_totals") && !share.includes("chat_messages"));
check("frontend share uses read-only endpoint", pdf.includes("requestReadonlyShareLink") && pdf.includes("/share-link"));
check("invite and read-only QR modes are separate", qr.includes('mode?: "invite" | "view"') && qr.includes("requestInviteShareLink") && qr.includes("requestReadonlyShareLink"));
check("trip Excel export includes participant budget", pdf.includes("exportTripRoutePlanToExcel") && pdf.includes("participantTotals"));
check("trip PDF includes participant budget", pdf.includes("participantBudgetSection") && pdf.includes("participantTotals"));
check("public shared route is noindex", read("client/src/app/(app)/shared-trip/[token]/page.tsx").includes("noindex") || read("client/src/app/(app)/shared-trip/[token]/page.tsx").includes("index: false"));

check("CMS pages have draft/published status", pages.includes('name: "status"') && pages.includes('value: "draft"') && pages.includes('value: "published"'));
check("CMS public access filters published", pages.includes('status: { equals: "published" }') && pageApi.includes('status: { equals: "published" }'));
check("CMS page title max is 125", pages.includes("maxLength: 125"));
check("CMS rich text max is 15000", pages.includes("PAGE_BODY_MAX_CHARS = 15_000"));
check("CMS page has meta title and description", pages.includes('name: "metaTitle"') && pages.includes('name: "metaDescription"'));
check("tariffs are editable through Pages CMS", pages.includes("about, tariffs, contacts, privacy, terms") && read("client/src/components/pages/TariffsContent.tsx").includes('useCmsPage("tariffs")'));
check("CMS SEO fields drive metadata", seo.includes("createCmsRequestPageMetadata") && seo.includes("page.metaTitle") && seo.includes("page.metaDescription"));

check("landing header uses BELTRIP image", landingHeader.includes('src="/beltrip-logo.webp"'));
check("landing has planner, language selector and a single account CTA", landingHeader.includes("header.planner") && landingHeader.includes("header.login") && landingHeader.includes("landing-language") && !landingHeader.includes("header.register"));
check("BELTRIP logo asset exists", exists("client/public/beltrip-logo.webp"));

const publicAppFiles = [
  "client/src/components/pages/AboutContent.tsx",
  "client/src/components/PublicLayout.tsx",
  "client/src/lib/seo.ts",
  "client/src/app/(app)/layout.tsx",
  "client/src/app/(app)/opengraph-image.tsx",
  "client/src/components/auth/AuthHeroPanel.tsx",
  "client/src/components/auth/AuthPageShell.tsx",
  "client/src/components/auth/AuthFormSkeleton.tsx",
];
const stale = publicAppFiles.filter((file) => /Vandrouka|Вандроука|Вандроўка/.test(read(file)));
check("public platform old brand removed", stale.length === 0, stale.join(", "));

for (const locale of ["ru", "en", "be", "zh"]) {
  const data = JSON.parse(read(`client/src/i18n/locales/${locale}/translation.json`));
  check(`${locale} shared-trip translations exist`, Boolean(data.sharedTrip?.readOnly && data.qr?.viewTitle && data.pdf?.copyRouteLink));
}

console.log(`${passed}/${passed + failed} platform completion checks passed`);
process.exit(failed ? 1 : 0);
