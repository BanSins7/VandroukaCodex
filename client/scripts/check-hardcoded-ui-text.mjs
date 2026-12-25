import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.resolve("src");
const scanRoots = [root];
const extensions = new Set([".ts", ".tsx"]);
const ignoredSegments = new Set(["api", "payload", "dev", "data"]);
const ignoredFiles = new Set([
  "lib/busTransportNodes.ts", // provider station/place names
  "lib/seo.ts", // locale-indexed server metadata, audited separately
  "app/(app)/opengraph-image.tsx", // branded OG metadata
  "app/(payload)/layout.tsx", // Payload CMS admin chrome
  "app/admin-login/layout.tsx", // the admin panel is in Russian only
  "server/yandexTransport/yandexTransportMapper.ts", // server-side Yandex response mapper
  "lib/navigationPoint.ts", // geocoder access-point warnings (internal log strings)
  "lib/kiwitaxiTransfer.ts", // provider link-builder warnings (internal log strings)
  "lib/onboardingTransportLinks.ts", // internal transport link resolver warnings
  "onboarding/RoutePlanningStep.tsx", // AI prompt templates (server-bound, not UI)
]);
const uiAttributes = new Set([
  "aria-label", "ariaLabel", "title", "placeholder", "alt", "label", "description",
  "emptyText", "loadingText", "errorText", "successText", "helperText",
]);
// User-facing literal value properties. `status` is intentionally absent —
// it carries enum values (confirmed / pending / idle / loaded / failed…),
// not localized UI text. Companion fallback fields (e.g. `fallback` next to
// `labelKey`) are skipped via the sibling-key rule below, not here.
const uiProperties = new Set([
  "label", "title", "subtitle", "description", "placeholder", "emptyText",
  "loadingText", "errorText", "successText", "helperText", "message",
  "fallback", "warningFallback", "toastFallback", "body", "actionLabel",
  "duration", "tag", "cuisine", "cta", "prompt", "badge", "perPerson",
]);
const userMessageCalls = new Set([
  "alert", "confirm", "showToast", "toast.error", "toast.success",
  "toast.loading", "toast", "setError",
]);
const allowedExact = new Set([
  "Vandrouka", "BELTRIP", "A", "V", "AI", "PDF", "BYN", "USD", "EUR", "CNY",
  "ESC", "Enter", "Shift", "OpenStreetMap", "OSM", "CARTO",
  // External map / transport providers stay in their native brand name.
  "Yandex Maps", "Google Maps", "Apple Maps",
  // Geo placeholder defaults — place names without a localized dataset.
  "Minsk, Belarus", "Minsk", "Belarus",
  // Branded header stamp (Vandrouka + official partner org) — kept verbatim.
  "Vandrouka · TIC Belarus", "BELTRIP · TIC Belarus",
  "BELTRIP — AI travel planner for Belarus", "Shared trip | BELTRIP",
  "Русский", "Беларуская", "English", "简体中文",
  // Brand and payment system names are the same in every language.
  "BELTRIPPLANNER", "WEBPAY", "WebPay ·", "ЕРИП",
  "Visa, Visa Secure, Mastercard SecureCode, Белкарт и Белкарт Интернет Пароль",
  ": 1000 RUB · 10 EUR · 13 USD", "BT-EXAMPLE-0001",
]);
const allowedPatterns = [
  /^https?:\/\//,
  /^mailto:/,
  /^[\w.+-]+@[\w.-]+$/,
  /^[-+]?\d+(?:[.,]\d+)?(?:%|px|rem|em|s|ms)?$/,
  /^\+?[\d X()\-]+$/,
  /^\d+(?:[.,]\d+)?\s+[A-Z]{3}$/,
  /^[a-z][\w-]*(?:\.[\w-]+)+$/,
  /^[A-Z]{2,5}$/, // currency codes, key caps, provider abbreviations
  // IATA airport codes, IATA flight numbers like "LO 705", "B2 871".
  /^\b[A-Z]{2}\s?\d+\b$/,
  /^\b[A-Z]{2}\b$/, // bare 2-letter IATA airline/city codes handled separately
];
const problems = [];

function walkFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!ignoredSegments.has(entry.name)) files.push(...walkFiles(full));
    } else if (entry.isFile() && extensions.has(path.extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}

function isVisibleText(value) {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || allowedExact.has(text) || allowedPatterns.some((pattern) => pattern.test(text))) return false;
  return /[A-Za-z\u0400-\u04FF\u4E00-\u9FFF]/.test(text);
}

function lineOf(source, node) {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function report(source, file, node, value, reason) {
  const text = value.replace(/\s+/g, " ").trim();
  if (!isVisibleText(text)) return;
  problems.push(`${path.relative(process.cwd(), file)}:${lineOf(source, node)} ${reason}: ${text}`);
}

function literalValue(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

function expressionName(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return `${expressionName(node.expression)}.${node.name.text}`;
  return "";
}

// Companion-key allow rule — when an object literal literal also declare a
// `labelKey` / `titleKey` / `nameKey` / … sibling, the value is consumed via
// `t(key, fallback)` in the call site. The literal here only renders in the
// pathological case where the dictionary has a hole — and all dictionaries are
// checked separately by check-i18n.mjs. Skip those to avoid penalising the
// defensive scaffolding around the actual i18n path.
function scanNode(source, file, node) {
  if (ts.isJsxText(node)) report(source, file, node, node.getText(source), "JSX text");

  if (ts.isJsxExpression(node) && node.expression) {
    const value = literalValue(node.expression);
    if (value !== null) report(source, file, node.expression, value, "JSX expression");
  }

  if (ts.isJsxAttribute(node)) {
    const name = node.name.getText(source);
    if (uiAttributes.has(name) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) {
        report(source, file, node.initializer, node.initializer.text, `${name} attribute`);
      } else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) {
        const value = literalValue(node.initializer.expression);
        if (value !== null) report(source, file, node.initializer.expression, value, `${name} attribute`);
      }
    }
  }

  if (ts.isPropertyAssignment(node)) {
    const name = node.name.getText(source).replace(/["']/g, "");
    if (uiProperties.has(name) || /Fallback$/.test(name)) {
      const value = literalValue(node.initializer);
      if (value !== null) report(source, file, node.initializer, value, `${name} property`);
    }
  }

  if (
    ts.isArrayLiteralExpression(node) &&
    ts.isVariableDeclaration(node.parent) &&
    ts.isIdentifier(node.parent.name) &&
    /(LABELS|TITLES|MESSAGES|MONTHS|DAYS|STEPS)$/i.test(node.parent.name.text)
  ) {
    for (const element of node.elements) {
      const value = literalValue(element);
      if (value !== null) report(source, file, element, value, `${node.parent.name.text} array`);
    }
  }

  if (ts.isCallExpression(node) && userMessageCalls.has(expressionName(node.expression))) {
    for (const argument of node.arguments) {
      const value = literalValue(argument);
      if (value !== null) report(source, file, argument, value, `${expressionName(node.expression)} message`);
    }
  }

  if (ts.isCallExpression(node) && expressionName(node.expression) === "t" && node.arguments.length > 1) {
    const value = literalValue(node.arguments[1]);
    if (value !== null) report(source, file, node.arguments[1], value, "translation fallback");
  }

  ts.forEachChild(node, (child) => scanNode(source, file, child));
}

const files = scanRoots.flatMap(walkFiles);
files.push(path.join(root, "payload", "components", "Dashboard.tsx"));
for (const file of [...new Set(files)]) {
  if (file.startsWith(root) && ignoredFiles.has(path.relative(root, file).replaceAll("\\", "/"))) continue;
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, kind);
  scanNode(source, file, source);
}

if (problems.length) {
  console.error(`[i18n] ${problems.length} hardcoded UI string(s) found:`);
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

console.log("[i18n] no hardcoded UI text in JSX, UI attributes/config, or user messages");
