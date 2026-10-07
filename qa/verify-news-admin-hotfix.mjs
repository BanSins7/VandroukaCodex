import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const checks = [];

function check(name, condition) {
  if (!condition) {
    console.error(`FAIL ${name}`);
    process.exitCode = 1;
    return;
  }
  checks.push(name);
  console.log(`PASS ${name}`);
}

const page = read("client/src/screens/PersonalSessionPage.tsx");
const styles = read("client/src/screens/PersonalSessionPage.module.scss");
const middleware = read("client/src/middleware.ts");
const loginPage = read("client/src/app/admin-login/page.tsx");

check("dashboard news uses canonical /article source", page.includes('articles as landingArticles') && page.includes("localizeArticle(article, locale)"));
check("featured news uses its own article image", page.includes('url("${featuredArticle.image}")'));
check("featured article is removed from latest grid", page.includes("articles.slice(1)"));
check("dashboard article renders original content blocks", page.includes("renderNewsArticleBlock") && page.includes("articleInlineImage"));
check("hardcoded mountain image is gone", !styles.includes("photo-1506905925346-21bda4d32df4"));
check("featured content has top breathing room", styles.includes("padding: 28px 44px 38px"));
check("article body is readable on dashboard theme", styles.includes("background: var(--c-plum-surface)") && styles.includes("color: var(--c-plum-text)"));
check("admin login is rewritten to standalone route", middleware.includes('pathname === "/admin/login"') && middleware.includes('url.pathname = "/admin-login"'));
check("standalone admin login uses existing Payload login client", loginPage.includes('from "@/payload/components/Login"'));

if (process.exitCode) process.exit(process.exitCode);
console.log(`News/admin hotfix QA passed: ${checks.length}/${checks.length}`);
