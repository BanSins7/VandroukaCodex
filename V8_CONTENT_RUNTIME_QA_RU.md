# BELTRIP V8 — предметный runtime QA контента

Этот пакет **ничего не меняет в БД**. Он нужен именно для проверки того, что реально лежит
в текущей локальной БД и реально может быть показано пользователю.

Проверяется:

- active+published карточки;
- координаты (в том числе грубая проверка границ Беларуси);
- фактическая готовность фото к публичной выдаче: stored WebP, approve, attribution,
  допустимая лицензия, source page, verified_at;
- разрешение опубликованных фото;
- стоимость входа + наличие подтверждающего источника;
- ключевые визитные места/ЮНЕСКО/заповедники;
- отдельный lodging-чек: отель Мирского замка, «Палац» в Несвиже,
  «Белые луга», «Наносы Отдых», «Кветкі яблыні»;
- CMS events 2024 против canonical snapshot из клиентского проекта;
- missing/extra events и расхождения полей;
- broad dates и cross-month date ranges;
- HTML-галерея всех активных карточек для ручной визуальной QA фотографий.

Запуск:

```powershell
cd C:\vandrouka\server

$env:BACKEND_URL="http://localhost:4000"

node .\scripts\qa-audit-client-content-v8.mjs `
  --backend=http://localhost:4000 `
  --out-dir=..
```

Результаты появятся в `C:\vandrouka`:

- `qa-content-audit-v8.json`
- `qa-content-audit-v8.md`
- `qa-content-audit-v8.html`

Открой `qa-content-audit-v8.html` в браузере при запущенном backend. Это визуальная
проверка реальных картинок, а не статический тест.

Никаких паролей/токенов в отчёт не пишется.
