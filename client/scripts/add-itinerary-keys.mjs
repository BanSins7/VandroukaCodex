import fs from "node:fs";
function setPath(o, p, v){const ps=p.split(".");let c=o;for(let i=0;i<ps.length-1;i++){if(c[ps[i]]==null||typeof c[ps[i]]!=="object")c[ps[i]]={};c=c[ps[i]];}c[ps[ps.length-1]]=v;return o;}
const idx = {"ru":0,"en":1,"be":2,"zh":3};
const ex = {
  "itinerary.removeFromChip": ["Убрать {{name}} из расписания", "Remove {{name}} from schedule", "Прыбраць {{name}} з раскладу", "从日程移除 {{name}}"],
  "itinerary.exportIcsBtn": ["Экспорт .ics", "Export .ics", "Экспарт .ics", "导出 .ics"],
};
for (const l of ["ru","en","be","zh"]) {
  const d = JSON.parse(fs.readFileSync(`src/i18n/locales/${l}/translation.json`, "utf8"));
  for (const [k,v] of Object.entries(ex)) {
    function get(o, p) { return p.split(".").reduce((a,c)=>a==null?undefined:a[c], o); }
    if (get(d, k) === undefined) setPath(d, k, v[idx[l]]);
  }
  fs.writeFileSync(`src/i18n/locales/${l}/translation.json`, JSON.stringify(d, null, 2) + "\n");
}
console.log("ok");
