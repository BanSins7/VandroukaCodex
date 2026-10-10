#!/usr/bin/env node
/** Contract test for Wave 1 inventory. No DB or external modules. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'beltrip-i18n-wave1-'));
try {
  const proc = spawnSync(process.execPath,[path.join(root,'qa/audit-public-localization.mjs'),'--out',temp,'--strict'],{cwd:root,encoding:'utf8'});
  if(proc.status !== 0) throw new Error(`Audit failed:\n${proc.stdout}\n${proc.stderr}`);
  const report = JSON.parse(fs.readFileSync(path.join(temp,'localization-audit.json'),'utf8'));
  const assert = (condition, label) => {if(!condition) throw new Error(label);console.log('PASS '+label);};
  assert(JSON.stringify(report.languages) === JSON.stringify(['ru','be','en','zh']), 'Four intended locales');
  assert(report.dictionaries.stats.every(x=>x.missing===0 && x.extra===0 && x.placeholderMismatch===0), 'Dictionary parity/placeholder integrity');
  assert(report.calendar.matchedById + report.calendar.sourceIdsWithoutLocalization === report.calendar.uniqueSourceIds, 'Calendar IDs classified without loss');
  assert(report.calendar.sourceRecords >= 100 && report.calendar.uniqueSourceIds === report.calendar.sourceRecords, 'Canonical calendar distinct records');
  assert(report.staticSourceReview.scannedFiles > 100 && report.staticSourceReview.filesWithCandidates > 0, 'Public-source scanning executed');
  assert(report.contracts.every(x=>x.found), 'All critical source contracts present');
  assert(fs.statSync(path.join(temp,'public-russian-candidates.csv')).size > 0, 'CSV candidate report emitted');
  assert(report.unresolvedProductionChecks.length > 0, 'Production verification not falsely claimed');
  console.log('Wave 1 audit QA: 8/8 passed');
} finally {fs.rmSync(temp,{recursive:true,force:true});}
