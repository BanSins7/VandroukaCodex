#!/usr/bin/env node
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const original=JSON.parse(fs.readFileSync(`${root}/client/src/landing/data/allEvents179.json`,'utf8')).events;
const entries=JSON.parse(fs.readFileSync(`${root}/client/src/i18n/calendarEvents179.json`,'utf8')).events;
const languages=['be','en','zh'];
const fields=['description','location','organizer'];
let checked=0;
assert.equal(original.length,179);assert.equal(Object.keys(entries).length,179);
assert.equal(new Set(original.map(x=>x.id)).size,179);
const yearTime=/(?<![0-9])(?:19\d\d|20\d\d|(?:[01]?\d|2[0-3]):[0-5]\d)(?![0-9])/g;
for (const [index,event] of original.entries()){
 const record=entries[event.id];assert.ok(record,`missing ${event.id}`);
 assert.equal(record.source.title,event.title,`title drift ${event.id}`);
 for (const lang of languages){
  const trans=record.translations[lang];
  assert.ok(trans?.title?.trim(),`title missing ${event.id} ${lang}`);checked++;
  if(lang==='be') assert.ok(!/[щЩъЪ]/.test(trans.title),`Russian letters ${event.id} ${lang}`);
  if(lang!=='be') assert.ok(!/[А-ЯЁа-яёЎўІі]/.test(trans.title),`unlocalized title ${event.id} ${lang}`);
  for(const field of fields){
   if(index>=80){assert.ok(!trans[field],`unreviewed content marked ready: ${event.id}/${lang}/${field}`);continue;}
   assert.equal(record.source[field],event[field],`changed source ${event.id}/${field}`);
   assert.ok(typeof trans[field]==='string' && trans[field].trim().length>=(field==='description'?16:2),`missing ${event.id}/${lang}/${field}`);
   if(lang==='be')assert.ok(!/[щЩъЪ]/.test(trans[field]),`Russian-only letter ${event.id}/${lang}/${field}`);
   if(field==='description'){
    const important=[...new Set((event[field].match(yearTime)||[]))];
    for(const token of important)assert.ok(trans[field].includes(token),`year/time missing ${event.id}/${lang}: ${token}`);
   }
   checked++;
  }
 }
}
const e=(n,l)=>entries[original[n-1].id].translations[l];
assert.match(e(69,'en').title,/Dulcimer/);
assert.doesNotMatch(e(69,'en').title,/Cymbals/);
assert.match(e(67,'en').description,/Rusalka/);
assert.match(e(67,'zh').title,/鲁萨尔卡/);
assert.match(e(77,'zh').title,/歌曲与音乐/);
assert.match(e(63,'en').title,/Wind/);
for(const n of [60,72,75,79]) for(const lang of languages){
 assert.ok(e(n,lang).description.includes('2024'),`historical 2024 notice missing: ${n} ${lang}`);
}
console.log(`PASS localization content QA: ${checked} localized values, 179 source IDs, terminology and historical notices`);
