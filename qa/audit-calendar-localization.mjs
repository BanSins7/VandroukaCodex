#!/usr/bin/env node
/** Read-only calendar localization coverage report. Node 20+. */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
const root=process.cwd();
const args=process.argv.slice(2);
const option=name=>{const idx=args.indexOf(name);return idx>=0?args[idx+1]:null;};
const target=path.resolve(option('--out')||'localization-audit/wave4-calendar');
const strict=args.includes('--strict');
const source=JSON.parse(fs.readFileSync(path.join(root,'client/src/landing/data/allEvents179.json'),'utf8')).events;
const translations=JSON.parse(fs.readFileSync(path.join(root,'client/src/i18n/calendarEvents179.json'),'utf8')).events;
const languages=['be','en','zh'];
const visibleFields=['title','description','location','organizer'];
const all=[];
let stale=0;
for(const event of source){
 const entry=translations[event.id];
 for(const language of languages){
  const missing=[];
  if(!entry || entry.source.title!==event.title)stale++;
  for(const field of visibleFields){
   // A missing Russian field is not a translation gap: do not invent venues/organisers.
   if(typeof event[field] !== 'string' || !event[field].trim())continue;
   const translated=entry?.translations[language]?.[field];
   const expected=entry?.source[field];
   if(!translated || typeof translated!=='string' || !translated.trim() || expected!==event[field])missing.push(field);
  }
  const sourceNote=entry?.source?.dateLabel;
  if(sourceNote!==undefined && (sourceNote!==event.dateLabel || !entry?.translations[language]?.dateLabel))missing.push('dateLabel');
  all.push({sourceIndex:event.sourceIndex,id:event.id,locale:language,sourceTitle:event.title,missingFields:missing,translatedFields:visibleFields.filter(f=>typeof event[f]==='string' && event[f].trim() && !missing.includes(f))});
 }
}
const byLang=Object.fromEntries(languages.map(lang=>{
 const subset=all.filter(e=>e.locale===lang);
 return [lang,{
  cards:subset.length,
  fullyTranslatedDetails:subset.filter(e=>e.missingFields.length===0).length,
  missingDetails:subset.filter(e=>e.missingFields.length>0).length,
  titles:subset.filter(e=>e.translatedFields.includes('title')).length,
  descriptions:subset.filter(e=>e.translatedFields.includes('description')).length,
  locations:subset.filter(e=>e.translatedFields.includes('location')).length,
  organizers:subset.filter(e=>e.translatedFields.includes('organizer')).length,
  localizedEditorialDates:subset.filter(e=>translations[e.id]?.source.dateLabel!==undefined && !e.missingFields.includes('dateLabel')).length,
 }];
}));
const summary={generatedAt:new Date().toISOString(),sourceCount:source.length,locales:languages,staleSourceTitles:stale,coverage:byLang,strictPassed:all.every(e=>e.missingFields.length===0)&&stale===0};
fs.mkdirSync(target,{recursive:true});
fs.writeFileSync(path.join(target,'summary.json'),JSON.stringify(summary,null,2)+'\n');
const csv=value=>'"'+String(value??'').replaceAll('"','""')+'"';
const missing=[['sourceIndex','id','locale','sourceTitle','missingFields'],...all.filter(e=>e.missingFields.length).map(e=>[e.sourceIndex,e.id,e.locale,e.sourceTitle,e.missingFields.join(';')])];
fs.writeFileSync(path.join(target,'missing-fields.csv'),missing.map(row=>row.map(csv).join(',')).join('\n')+'\n');
const allCsv=[['sourceIndex','id','locale','translatedFields','missingFields'],...all.map(e=>[e.sourceIndex,e.id,e.locale,e.translatedFields.join(';'),e.missingFields.join(';')])];
fs.writeFileSync(path.join(target,'coverage.csv'),allCsv.map(row=>row.map(csv).join(',')).join('\n')+'\n');
console.log(JSON.stringify(summary,null,2));
console.log('Saved report to',target);
if(strict&&!summary.strictPassed)process.exitCode=2;
