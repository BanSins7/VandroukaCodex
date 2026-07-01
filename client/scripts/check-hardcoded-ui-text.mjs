import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.resolve("src");
const scannedDirs = new Set(["app", "components", "onboarding", "registration", "screens"]);
const textRe = /[\u0400-\u04FF]|В·|вЂ|в†|в|рџ|Р[А-Яа-яЁё]/;
const attrNames = new Set(["aria-label", "title", "placeholder", "label"]);
const problems = [];

function walkFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(full));
    else if (entry.isFile() && full.endsWith(".tsx")) files.push(full);
  }
  return files;
}

function lineOf(source, node) {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function report(source, file, node, text, reason) {
  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact || !textRe.test(compact)) return;
  problems.push(`${path.relative(process.cwd(), file)}:${lineOf(source, node)} ${reason}: ${compact}`);
}

function scanExpression(source, file, node, reason) {
  if (ts.isCallExpression(node)) return;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    report(source, file, node, node.text, reason);
    return;
  }
  ts.forEachChild(node, (child) => scanExpression(source, file, child, reason));
}

function scanNode(source, file, node) {
  if (ts.isJsxText(node)) {
    report(source, file, node, node.getText(source), "JSX text");
  }

  if (ts.isJsxAttribute(node)) {
    const name = node.name.getText(source);
    const initializer = node.initializer;
    if (attrNames.has(name) && initializer) {
      if (ts.isStringLiteral(initializer)) {
        report(source, file, initializer, initializer.text, `${name} attr`);
      } else if (ts.isJsxExpression(initializer) && initializer.expression) {
        scanExpression(source, file, initializer.expression, `${name} attr expression`);
      }
    }
  }

  ts.forEachChild(node, (child) => scanNode(source, file, child));
}

for (const dirName of scannedDirs) {
  const dir = path.join(root, dirName);
  if (!fs.existsSync(dir)) continue;
  for (const file of walkFiles(dir)) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    scanNode(source, file, source);
  }
}

if (problems.length > 0) {
  console.error("[i18n] hardcoded UI text found:");
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

console.log("[i18n] no hardcoded Cyrillic/mojibake UI text in JSX");
