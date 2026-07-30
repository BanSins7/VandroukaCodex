# Пакет 15 — кабинет, навигация, адаптивность и доступность

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Проведи системное доведение текущего кабинета и trip workspace: единая понятная навигация, необходимые footer/legal/support links, active states, mobile shell, keyboard/a11y, маршруты доступны за разумное число действий. Не меняй product ownership разделов.

## Владение

- `DashboardShell`, `PersonalSessionPage`, trip navigation/layout;
- shared header/mobile nav/footer;
- localized route helpers;
- CSS/layout/accessibility tests.

Не добавлять personal Alesya tab: Alesya остается внутри trip. Не возвращать trip dropdown/new-trip shortcut, удаленные по текущему contract, без отдельного product approval. Не возвращать booking section.

## Инвентаризация

До правок составь таблицу:

- route;
- кто имеет доступ;
- desktop entry;
- mobile entry;
- active state;
- direct URL/reload;
- browser back/forward;
- empty/loading/error;
- heading/landmark;
- required actions from dashboard.

Проверь profile, trips, news, friends, settings, trip sections, notifications, support/legal.

## Навигация

- locale prefix сохраняется;
- active state определяется по route, не fragile label;
- auth redirect безопасный;
- mobile menu trap/focus/escape;
- no horizontal overflow;
- direct links не зависят от предварительного store state;
- back/forward не сбрасывает несохраненную форму без предупреждения;
- user всегда понимает текущую поездку/раздел;
- ссылки footer/legal/support присутствуют там, где требует ТЗ, но не дублируют workspace controls.

## Accessibility

Цель WCAG 2.1 AA практическими проверками:

- один корректный `h1`;
- landmarks/header/nav/main/footer;
- skip link;
- labels/descriptions/errors;
- keyboard order;
- visible focus;
- dialogs focus trap/restore;
- status announcements без spam;
- contrast;
- buttons vs links semantic;
- icon accessible names;
- images alt или decorative;
- map/table text alternative;
- motion respects reduced motion;
- 200% zoom/reflow;
- touch targets.

Не лечить axe warning бессмысленным `aria-label`.

## Responsive matrix

- 320x568;
- 360x800;
- 390x844;
- 768/1024 tablet;
- 1440x900;
- very long RU/BE and compact ZH strings;
- Safari sticky/flex overflow;
- Firefox form controls;
- Chromium/Edge.

## Performance UX

- avoid unnecessary route prefetch/data waterfalls;
- skeleton не меняет layout резко;
- image sizing;
- no perpetual spinner;
- errors локальны и retriable;
- offline state не показывает stale success как fresh.

## Tests

- route inventory automated smoke;
- keyboard-only critical paths;
- axe or equivalent on core screens;
- screenshot matrix;
- direct/reload/back/forward;
- no horizontal overflow assertion;
- active state locales;
- menu/dialog focus;
- reduced motion;
- organizer/member/outsider navigation visibility;
- regression removed Alesya/booking/dropdown.

## Acceptance

- Core destinations достижимы напрямую и предсказуемо.
- 320px usable.
- Ноль serious/critical automated a11y findings; manual keyboard passed.
- Removed product surfaces не вернулись.
- Footer/legal/support соответствуют ТЗ и не ломают app shell.

## Проверки

```bash
cd client
npm run type-check
npm run check:i18n
npm run lint
npm run build
cd ..
npm run qa:static
npm run qa:e2e -- --grep "navigation|accessibility|responsive"
```

