BELTRIP — PART 1/3 — complete calendar 179 events

- Все 179 enriched событий становятся источником календаря.
- 140 переданных фотографий лежат локально в client/public/events-all.
- Для 39 событий без фотографии отображается чёрная заглушка.
- Landing Events, dashboard Events и detail поддерживают отсутствие фото.
- Старый 55-event curated snapshot оставлен как release/rollback compatibility source.

Проверка:
node qa/verify-events-calendar-179.mjs
npm --prefix client run type-check
git diff --check
