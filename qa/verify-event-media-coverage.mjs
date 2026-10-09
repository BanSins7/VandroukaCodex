/** Run on the checked-out current project. Reports actual local files, not just populated JSON fields. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const doc=JSON.parse(fs.readFileSync(path.join(root,'client/src/landing/data/allEvents179.json'),'utf8'));
assert.equal(doc.events.length,179,'Expected exactly 179 enriched events');
const missing=[];
const external=[];
const invalid=[];
for(const e of doc.events){
  const url=String(e.image||'').trim();
  if(!url){ missing.push({event:e.sourceIndex,reason:'empty image'}); continue; }
  if(/^https?:\/\//i.test(url)){external.push({event:e.sourceIndex,url});continue;}
  if(!/^\/(?!\/)[\w/.-]+\.(?:jpe?g|png|webp|avif)(?:\?.*)?$/i.test(url) || url.includes('..')){
    invalid.push({event:e.sourceIndex,url});continue;
  }
  const filename=path.join(root,'client/public',url.slice(1).split('?')[0]);
  if(!fs.existsSync(filename)||!fs.statSync(filename).isFile()||fs.statSync(filename).size===0){
    missing.push({event:e.sourceIndex,url});
  }
}
console.log(`Total events: ${doc.events.length}`);
console.log(`Valid local files: ${179-missing.length-invalid.length-external.length}`);
console.log(`External images requiring HTTP check: ${external.length}`);
console.log(`Missing local images: ${missing.length}; Invalid paths: ${invalid.length}`);
for(const issue of [...invalid,...missing].slice(0,60)) console.log('ISSUE',JSON.stringify(issue));
if(missing.length||invalid.length){
  console.error('FAIL physical photo coverage; do not claim all calendar images are available.');
  process.exitCode=1;
}else{
  console.log('PASS local static media paths (external assets still require HTTP validation)');
}
