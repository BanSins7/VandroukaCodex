import fs from "node:fs";
function setPath(o, p, v){const ps=p.split(".");let c=o;for(let i=0;i<ps.length-1;i++){if(c[ps[i]]==null||typeof c[ps[i]]!=="object")c[ps[i]]={};c=c[ps[i]];}c[ps[ps.length-1]]=v;return o;}
const idx = {"ru":0,"en":1,"be":2,"zh":3};
const ex = {
  "blog.save": ["Сохранить", "Save", "Захаваць", "保存"],
  "blog.unsave": ["Убрать из сохранённого", "Remove from saved", "Прыбраць з захаванага", "从收藏移除"],
  "blog.saveArticle": ["Сохранить статью", "Save article", "Захаваць артыкул", "保存文章"],
  "blog.saved": ["Сохранено", "Saved", "Захавана", "已保存"],
  "blog.submitFailed": ["Не удалось отправить статью.", "Failed to submit article.", "Не атрымалася адправіць артыкул.", "文章提交失败。"],
  "blog.category.routes": ["Маршруты", "Routes", "Маршруты", "路线"],
  "blog.category.tips": ["Советы", "Tips", "Парады", "提示"],
  "blog.category.culture": ["Культура", "Culture", "Культура", "文化"],
  "blog.category.nature": ["Природа", "Nature", "Прырода", "自然"],
  "blog.category.food": ["Еда", "Food", "Ежа", "美食"],
  "blog.category.history": ["История", "History", "Гісторыя", "历史"],
  "blog.shortDescPlaceholder": ["Краткое описание для превью", "Short summary for the preview", "Кароткае апісанне для прэв'ю", "预览简介"],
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
