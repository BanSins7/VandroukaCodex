# Пакет 22 — landing, публичная навигация и discovery

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Доработай публичную часть так, чтобы она сразу объясняла ценность сервиса, выводила реальные карточки беларуско-туристических объектов на первый план и давала прямой вход в «Составить свой маршрут». Не делай произвольный ребрендинг: сначала зафиксируй проблемы текущего landing доказательствами и предложи минимальную систему улучшений.

## Владение

- `server/landing/**`;
- public Next routes/header/footer;
- public catalog teaser/read facade;
- localized public navigation;
- landing accessibility/performance/E2E.

Не менять authenticated onboarding internals, trip workspace, budget/chat/admin. Guest planner реализует пакет 04; здесь только entry/preview contract.

## Исследование перед правками

1. Запусти landing и public Next локально.
2. Сними desktop/mobile screenshots RU/EN.
3. Проверь:
   - первое впечатление и ясность value proposition;
   - CTA;
   - видимость реальных POI;
   - route to catalog/planner/auth;
   - доверие: источники, отсутствие fake numbers;
   - performance/video fallback;
   - four-locale route consistency.
4. Составь список `добавить / убрать / оставить` с причиной и acceptance metric.
5. Не использовать выдуманные отзывы, счетчики туристов, награды или партнеров.

## Public information architecture

Меню должно вести на:

- главную;
- каталог и календарь событий;
- о платформе;
- тарифы;
- блог;
- FAQ;
- контакты;
- вход;
- «Составить маршрут».

Locale-prefixed URLs, direct/reload/back-forward обязательны. Dropdown только если реально нужен подразделам и полностью keyboard-accessible.

## Hero/discovery

- четко: планирование поездок по Беларуси для одного и группы;
- основной CTA открывает guest planner из пакета 04;
- secondary CTA открывает catalog;
- реальные опубликованные POI cards видны в первой/второй смысловой области;
- отдельный заметный вариант «Составить свой маршрут», а не скрытая карточка;
- cards получают данные из package 05 public API и показывают source-safe поля;
- card click дает полезную detail page/preview;
- no random/generic images;
- empty/provider/CMS failure имеет аккуратный fallback;
- video hero не блокирует LCP, имеет poster и reduced-data/motion behavior.

## Контент

- CMS-managed blocks только после package 06 и только published;
- статический fallback versioned/localized;
- RU/EN full, BE/ZH smoke;
- тарифы честно говорят, что online payment недоступна;
- sponsored/partner material маркируется явно и не влияет скрытно на organic ranking;
- no commission/payment claim без реализации.

## Design system

- современно, легко, дружелюбно, с отсылкой к природе/культуре Беларуси;
- существующий бренд и blue accents сохранять, если нет approved design authority;
- typography/spacing/cards/buttons form one token system;
- контраст/focus/touch targets;
- 320px no overflow;
- hero не занимает весь mobile экран без доступа к сути;
- одинаковая семантика CTA на всех локалях.

## Performance/SEO

- semantic headings;
- title/description/canonical/OpenGraph;
- sitemap/robots for published pages;
- image dimensions/formats/lazy loading;
- JS/video budget;
- no duplicate Vite/Next locale content drift;
- measure local Lighthouse-like baseline and after, не подгонять цифры без evidence.

## Tests

- every nav route RU/EN, BE/ZH smoke;
- hero CTAs;
- published card visible/draft hidden;
- catalog/guest planner contract;
- CMS/API failure;
- mobile 320/360/390 and desktop;
- keyboard menu/focus;
- reduced motion/data;
- no fake social proof;
- no broken image area;
- localized auth URL;
- performance budget regression.

## Acceptance

- Пользователь за первые секунды понимает продукт и может открыть реальные места или planner.
- Карточки объектов не спрятаны.
- Нет fake content/metrics/partner claims.
- Все public sections доступны из меню.
- Landing и Next locale contracts не расходятся.
- Не было production deploy.

## Проверки

```bash
cd server/landing
npm run build
cd ../../client
npm run type-check
npm run check:i18n
npm run build
cd ..
npm run qa:static
npm run qa:e2e -- --grep "landing|public navigation|catalog discovery"
```

