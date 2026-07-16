# Onboarding Handoff

## 2026-06-28 Integration Merge Update

This branch is now the integration branch created from `origin/main`, then merged in:

- `origin/feature/major-update-personal-session`
- `origin/feature/major-update-trip`
- latest `origin/feature/major-update-trip-creation` (`bff1607` at merge time)

Team decisions applied:

- `server` is now a normal tracked folder in this repo, not a gitlink/submodule.
- New trip entry is `/onboarding`; compatibility route `/dashboard/trip/new` redirects there.
- Onboarding final CTA saves and opens `/dashboard/trip/:tripId` overview.
- Onboarding autosaves after state changes; it creates one draft trip, writes `/trips/:id/creation`, updates trip meta/dates/budget, and sends selected friends into friends + trip invite/member flow.
- Old `/dashboard/chat`, `/dashboard/planner`, `/dashboard/map` routes now redirect instead of showing legacy primary surfaces.
- Personal-session visual system remains source for trips/news/friends/profile shell.
- Trip workspace remains source for `/dashboard/trip/:id/*`, group chat, budget, route, calendar, bookings, notes, tasks.
- OpenRouter is primary AI provider; fallback uses `GROQ_API_KEY`/`GROQ_MODEL` through provider abstraction.
- Google login button is mock-safe for now; email magic-link is real path.
- Profile settings now have backend route `/api/profile` with local fallback.
- Friends now have backend routes `/api/friends`, `/api/friends/invites`, `/api/friends/invites/:token/accept` with local fallback.
- Initial DB migration added: `server/migrations/001_initial_schema.sql`.

Conflict resolutions that matter:

- `DashboardShell.tsx`: merged personal route bypass + trip backend/dev auth flow.
- `GroupChat.tsx`, `GroupManagement.tsx`, `GroupChatContext.tsx`, `useTripEstimateSummary.ts`: trip branch won; these contain newer WS/RAG/trip workspace logic.
- `AuthScreenClient.tsx`: personal simple login UI won, wrapped in `Suspense`.
- `next.config.ts`: trip backend proxy/env won, strict `ignoreBuildErrors: false` kept, creation branch `ignoreBuildErrors: true` rejected.
- Locale files were deep-union merged; `npm run check:i18n` passes.

Validation already run on integration branch:

- `cd client && npm run type-check` passes.
- `cd client && npm run check:i18n` passes.
- `cd client && npm run build` passes with existing lint warnings only.
- `cd server && npm run type-check` passes.

Important reading rule for merger:

- This top `2026-06-28 Integration Merge Update` section is authoritative.
- Older sections below are preserved as branch history/context. If they say onboarding is local-only, logs to console, or goes to `/dashboard/planner`, that is superseded by the integration work above.
- Do not reintroduce legacy `/dashboard/planner`, `/dashboard/chat`, or `/dashboard/map` as primary navigation during merge. Keep redirects unless product explicitly changes route policy.
- If another branch re-adds `ignoreBuildErrors: true`, reject it. Current integration build succeeds with strict TypeScript validity.

Still check manually before final release:

- Run DB migration against real Postgres: `cd server && npm run migrate`.
- Start backend with real env and confirm migrations, seed catalog, RAG index do not fail.
- Test `/onboarding` authenticated flow against backend: draft trip creation, autosave, selected friends added, final redirect to `/dashboard/trip/:id`.
- Test `/dashboard/friends?invite=<token>` from another account/browser.
- Test `/dashboard/profile/*` saves to backend and survives refresh/logout/login.
- Verify OpenRouter env: `OPENROUTER_API_KEY`, optional `OPENROUTER_MODEL`.
- Verify Gmail API env for magic-link email: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_REDIRECT_URI`, `GMAIL_SENDER_EMAIL`, `AUTH_SECRET`, `FRONTEND_URL`.
- Decide whether password `/api/auth/register` should remain legacy or become strict email-verification-only. Current primary UX uses magic link.
- Review migration against production DB before deploy. It is additive/idempotent but large.
- Visual QA still needed after starting app: desktop + 390px mobile for `/dashboard/trips`, `/dashboard/news`, article pages, `/dashboard/friends`, `/dashboard/profile/*`, `/onboarding`, `/dashboard/trip/:id`.

Дата ревью: 2026-06-27.

Этот документ описывает новый модуль trip-onboarding, который сейчас лежит отдельно внутри `client/src/onboarding` и подключен на странице `/onboarding`. В проекте также есть старый `OnboardingTour` для тура по интерфейсу чата. Это разные сущности, их важно не смешивать.

## Быстрая Карта

- Новый wizard поездки: `client/src/onboarding/*`.
- Страница входа: `client/src/app/(app)/onboarding/page.tsx`.
- Client wrapper: `client/src/app/(app)/onboarding/OnboardingClient.tsx`.
- Главный управляющий компонент: `client/src/onboarding/OnboardingFlow.tsx`.
- Типы состояния: `client/src/onboarding/onboardingTypes.ts`.
- AI endpoint для Алеси: `client/src/app/api/ai/onboarding/route.ts`.
- Данные мест: `client/src/constants/attractions.ts`, сгенерированы из `PLACES_400_VERIFIED.md`.
- Внешние карты/геокодинг: `client/src/lib/mapApi.ts`, Leaflet, OpenStreetMap/Nominatim.
- Старый тур по интерфейсу: `client/src/components/OnboardingTour.tsx`, используется в `ChatScreen`.

## Что Делает Модуль

Onboarding собирает параметры будущей поездки по Беларуси:

1. Тип поездки: соло или с друзьями.
2. Участники, если выбрана поездка с друзьями.
3. Бюджет и валюта.
4. Место отправления.
5. Цель поездки.
6. Даты.
7. Маршрут по достопримечательностям.
8. Предпочтительный транспорт.
9. Финальное резюме и переход в trip overview.

Текущее состояние после integration merge: это уже не local-only прототип. `OnboardingFlow` создает draft trip через backend, autosave-ит state после изменений, сохраняет meta/dates/budget, добавляет выбранных друзей в friend graph и отправляет/применяет trip invites. Финальный переход идет на `/dashboard/trip/:tripId`; `/dashboard/planner` теперь только compatibility redirect.

## User Flow

### Вход

Пользователь открывает `/onboarding`. `page.tsx` задает metadata и `robots: { index: false, follow: false }`, затем рендерит `OnboardingClient`. Client wrapper оборачивает flow в `ThemeProvider`.

### Шаг 1: Trip Type

Файл: `TripTypeStep.tsx`.

Элементы:

- Заголовок и subtitle из `onboarding.tripTypeTitle` / `tripTypeSubtitle`.
- Карточка Solo Trip с иконкой `User`.
- Карточка Trip with Friends с иконкой `Users`.

Поведение:

- При выборе `solo` state получает `tripType: "solo"` и flow сразу переходит на `budget`.
- При выборе `friends` state получает `tripType: "friends"` и flow идет на `inviteFriends`.
- Кнопка Next скрыта на первом шаге, выбор карточки сам продвигает пользователя дальше.

### Шаг 2: Invite Friends

Файл: `InviteFriendsStep.tsx`.

Элементы:

- Заголовок/subtitle.
- Кнопка invite by link, копирует `MOCK_INVITE_LINK` через `navigator.clipboard`.
- Кнопка invite by email, открывает `mailto`.
- Поиск по имени или username.
- Список suggested friends из `SUGGESTED_FRIENDS`.
- Кнопки `Invite` / disabled `Invited`.
- Блок selected friends с chips и удалением каждого участника.
- Кнопка `Clear all`.
- В header доступна Skip.

Данные:

- `INITIAL_PARTICIPANTS`: Anna Kravtsova и Denis Volkov уже выбраны по умолчанию.
- `SUGGESTED_FRIENDS`: Alex Rivera, Sarah Chen.
- `createEmailInvite` есть в mock data, но в текущем UI не используется.

Поведение:

- Поиск фильтрует только моковый список suggested friends.
- Добавление не проверяет дубликаты внутри handler, но кнопка disabled для уже выбранных id.
- Skip переводит на `budget`.

Интеграционный пробел:

- Нет реальных пользователей, invite API, toast для copied link, email invite UI и persist invited users.

### Шаг 3: Budget

Файл: `BudgetStep.tsx`.

Элементы:

- Две карточки режима: `use-budget` и `no-limit`.
- Slider бюджета: 500-10000, шаг 100.
- Переключатель валют: BYN, RUB, USD, EUR.
- Отображение общей суммы через `toLocaleString`.
- Распределение бюджета: transport 30%, stay 45%, food 15%, fun 10%.
- Если выбран `no-limit`, показывается информационная карточка.
- В header доступен Skip с label `skipStep`.

Поведение:

- Меняется только `budgetMode`, `budgetAmount`, `budgetCurrency`.
- `onBudgetAllocationChange` передается в props, но внутри компонента не используется: распределение пока статичное.
- Skip переводит на `departure`.

Интеграционный пробел:

- Нет пересчета валют, нет editable allocation, нет связи с реальной сметой planner.

### Шаг 4: Departure

Файл: `DepartureStep.tsx`.

Элементы:

- Кнопка `Use current location` с loader.
- Поле ввода города/адреса.
- Leaflet-карта в read-only режиме.
- Кнопки zoom in, zoom out, locate.
- Карточка выбранной локации на карте.

Данные по умолчанию:

- `DEFAULT_DEPARTURE`: Minsk, Belarus.
- Если координат нет, используется Minsk: `53.9006, 27.559`.

Поведение:

- При геолокации браузера сначала сохраняются lat/lng и label координат.
- Потом идет reverse geocode в Nominatim, чтобы получить city/country.
- Ручной ввод на blur или Enter вызывает `geocodeCity(city, country)` из `mapApi.ts`.
- Если геокодинг успешный, source = `geocode`; если нет, source = `manual`.
- `geocodeCity` отклоняет координаты вне Беларуси.
- Leaflet CSS добавляется динамически из `https://unpkg.com/leaflet@1.9.4/dist/leaflet.css`.

Риски:

- Внешние запросы к Nominatim/OpenStreetMap могут падать из-за сети, rate limit или политики User-Agent.
- Карта и тайлы требуют сети.
- При source `manual` координат может не быть, последующие route генераторы используют Minsk fallback.

### Шаг 5: Trip Goal

Файл: `TripGoalStep.tsx`.

Элементы:

- Сетка карточек с иконками lucide:
  gastro, castles, nature, active, culture, family.
- У каждой карточки title и description из i18n.

Поведение:

- По умолчанию выбрано `culture`.
- Выбор меняет `selectedTripGoal`, переход дальше делается header-кнопкой Continue.

### Шаг 6: Dates

Файл: `DatesStep.tsx`.

Элементы:

- Два календаря: departure и return.
- Навигация по месяцам.
- Disabled past dates.
- Подсветка start/end/range/today.
- Карточка duration.
- Toggle flexible dates с `ToggleLeft`/`ToggleRight`.

Данные по умолчанию:

- `getDefaultTravelDates()` в `OnboardingFlow` ставит departure через 7 дней от текущей даты и return через 14 дней.

Поведение:

- Первый выбор задает departure и сбрасывает return.
- Второй выбор после departure задает return.
- Если выбранная дата раньше departure, она становится новой departure.
- Duration считается как inclusive days и nights = diff days.
- Flexible dates хранится как boolean, но пока не влияет на route generation.

### Шаг 7: Route Planning

Файл: `RoutePlanningStep.tsx`.

Это самый большой и наиболее важный шаг.

Элементы:

- Fullscreen layout: progress переносится в центр header.
- Левая часть: интерактивная Leaflet-карта.
- Map controls: zoom in, zoom out, locate departure.
- Правая панель: заголовок, subtitle.
- Список выбранных route stops.
- Drag handle для reorder через `@dnd-kit`.
- Remove button для каждой точки.
- Click/Enter по stop открывает modal.
- Discover section с рекомендованными местами.
- Карточки Discover: image, category, название, короткая причина, duration, fee, add button.
- Нижняя строка чата Алеси внутри route step.
- RoutePlaceModal для просмотра/добавления/удаления места.

Автогенерация маршрута:

- При первом входе, если `selectedRouteStops` пустой, вызывается `generateRoute(selectedTripGoal, departureLocation, travelDates)`.
- `generateRoute` берет `TOP_BELARUS_ATTRACTIONS`, фильтрует по категориям цели поездки, считает distance score от departure, rating score и fee score.
- Количество route stops: минимум 3, максимум 5, примерно `days + 1`.
- `recommendedPlaceIds` берутся из следующих scored places, которых нет в маршруте.

Карта:

- Маркеры строятся по выбранным `routePlaceIds`.
- Между точками рисуется dashed polyline.
- Если точек больше одной, карта fitBounds по route coordinates.
- Если одна точка, map.setView на нее.

Drag and drop:

- Используются `DndContext`, `SortableContext`, `useSortable`, `arrayMove`.
- После reorder пересчитывается поле `order`.

Модалка места:

- Открывается через `selectedPlaceModalId`.
- Показывает image, category, title, description, duration, price, distance from departure, Alesya insight.
- CTA меняется между `Add to route` и `Remove from route`.

AI внутри route step:

- Ввод идет в `/api/ai/onboarding`.
- В prompt передается текущий маршрут, доступные места из базы, правила route command.
- AI должен добавить в конец ответа machine-readable строку:
  `ROUTE_COMMAND:{"mode":"append|replace|remove|reorder|none","placeIds":["existing-place-id"]}`
- Клиент парсит команду и применяет ее к `selectedRouteStops`.
- Fallback parser ищет place ids и названия в user/assistant text.
- Поддерживаемые команды: append, replace, remove, reorder, none.

Риски:

- `parseRouteCommand` берет JSON регуляркой `\{[\s\S]*?\}`. Это ок для простого объекта, но хрупко при лишних фигурных скобках.
- AI может не вернуть machine command, тогда работает эвристика по id/name.
- `getAlesyaAvailableAttractions` ограничивает available places до 70, чтобы prompt не раздувался.
- В `categoryHints` есть русские подстроки; файл должен читаться как UTF-8.
- `lastAlesyaQuery` обновляется только когда команда реально меняет маршрут.
- Route planning не использует реальный routing API из `mapApi.ts`; polyline просто соединяет достопримечательности прямыми линиями.

### Шаг 8: Transport

Файл: `TransportStep.tsx`.

Элементы:

- Карточки выбора транспорта: car, train, bus, mixed.
- Recommended route card: старт, конец, total duration, total price.
- Если сегментов больше одного, есть expand/hide stops.
- Segment rows: mode icon, from/to, duration, provider, price, action button.
- Totals card.

Поведение:

- `makeSegments` генерирует mock segments из route stops.
- Если route stops меньше 2, используется fallback: Minsk -> Mir -> Nesvizh.
- Для train/bus/mixed/car заданы разные mock duration, price, provider и actionType.
- `useEffect` каждый раз синхронизирует generated segments в общий `OnboardingState.transport`.
- Action buttons:
  - `book` и `open-app` выглядят активными, но реального handler нет.
  - `help` и `placeholder` disabled.

Интеграционный пробел:

- Public transport map routing now uses Yandex Rasp schedules; car routing remains OSRM.
- Для будущей интеграции логично заменить `makeSegments` на данные из `mapApi.calculateMultiRouteAlternatives` или backend transport service.

### Шаг 9: Trip Summary

Файл: `TripSummaryStep.tsx`.

Элементы:

- Success check.
- Заголовок/subtitle.
- Details card:
  - route destinations,
  - dates,
  - duration,
  - participants.
- CTA `Go to planner`.

Поведение:

- Route destinations берутся из `selectedRouteStops` и `getAttractionById`.
- Если маршрута нет, fallback `Belarus trip`.
- Participants: solo = 1, friends = max(selectedFriends.length + 1, 2).
- CTA вызывает `handleOpenPlanner`, который пишет финальный state в консоль и делает `router.push("/dashboard/planner")`.

Интеграционный пробел:

- Нужно создать реальную поездку/маршрут перед переходом в planner или передать state через store/query/draft id.

## Layout И Общие Элементы

Файл: `OnboardingLayout.tsx`.

Элементы:

- Header:
  - back icon button,
  - brand `Vandrouka`,
  - centered progress for fullscreen steps,
  - `ThemeToggle`,
  - Skip button на invite/budget,
  - Next/Continue button.
- Main:
  - progress bar над контентом для обычных шагов,
  - step content wrapper,
  - wide/fullscreen variants.
- Floating Alesya FAB:
  - показывается на всех шагах кроме routePlanning,
  - открывает side panel `OnboardingAlesya`.

Примечание:

- `onSaveExit` передается из `OnboardingFlow`, но в `OnboardingLayout` не используется. Перевод `saveExit` тоже есть. Если нужна кнопка save/exit, ее нужно добавить в layout.

## Progress

Файл: `OnboardingProgress.tsx`.

Показывает:

- `Step current of total`.
- Progressbar с width = `currentStep / totalSteps * 100`.
- Label текущего шага.

Всего шагов: `TOTAL_STEPS = 9`.

## Alesya Side Panel

Файл: `OnboardingAlesya.tsx`.

Элементы:

- Backdrop.
- Aside panel.
- Header: avatar `A`, title, close.
- Messages list with Bot/User avatars.
- Typing dots / loader.
- Error message.
- Text input.
- Send button.

Поведение:

- При первом открытии добавляет welcome message.
- На send отправляет `message`, `conversationHistory`, `context` в `/api/ai/onboarding`.
- Читает streaming SSE-like ответ через `ReadableStream`.
- Ответ ожидается в OpenAI-compatible chunks: `data: { choices: [{ delta: { content } }] }`.
- История не включает welcome.
- Ошибка показывает i18n `alesyaError`.

Контекст из `OnboardingFlow`:

- step label,
- tripType,
- friends count/names,
- budget mode/amount/currency/allocation,
- departure label/source,
- selectedTripGoal,
- dates/flexible flag,
- route stop ids,
- preferred transport,
- transport segments.

Ограничение:

- Server route сейчас добавляет в system prompt не все поля context. Например departure, dates, routeStopIds, transportSegments в общем panel prompt почти не используются, кроме route step, где context собирается отдельно прямо в prompt message.

## AI Endpoint

Файл: `client/src/app/api/ai/onboarding/route.ts`.

Поведение:

- Requires provider env: OpenRouter primary, Groq fallback.
- Chat-completion calls must go through the provider abstraction.
- `temperature: 0.7`, `max_tokens: 400`, `stream: true`.
- Provider body is returned as `text/event-stream`.
- При ошибке возвращает один synthetic SSE chunk с русским fallback text.

Отладка:

- Если provider env неполный, endpoint вернет configuration error.
- Клиент ожидает stream. Если будет JSON error, `!res.ok` уйдет в generic error.
- Для route step нужно проверять не только видимый текст, но и наличие `ROUTE_COMMAND`.

## Data Model

Главный тип: `OnboardingState`.

Поля:

- `step`: текущий шаг.
- `tripType`: `solo | friends | null`.
- `selectedFriends`: массив participants.
- `emailInvites`: массив email invites, сейчас не используется UI.
- `budgetMode`: `use-budget | no-limit`.
- `budgetAmount`: number.
- `budgetCurrency`: BYN/RUB/USD/EUR.
- `budgetAllocation`: проценты transport/stay/food/fun.
- `departureLocation`: label, city, country, lat, lng, source.
- `selectedTripGoal`: gastro/castles/nature/active/culture/family.
- `travelDates`: departureDate, returnDate, flexibleDates.
- `routePlanning`: selectedRouteStops, recommendedPlaceIds, selectedPlaceModalId, lastAlesyaQuery.
- `transport`: preferredTransport, segments.

Сейчас state живет только в памяти компонента. Refresh страницы сбрасывает onboarding.

## Navigation Rules

Forward:

- tripType:
  - solo -> budget,
  - friends -> inviteFriends.
- inviteFriends -> budget.
- budget -> departure.
- departure -> tripGoal.
- tripGoal -> dates.
- dates -> routePlanning.
- routePlanning -> transport.
- transport -> placeholder/summary.
- placeholder -> только console log.

Back:

- inviteFriends -> tripType.
- budget -> inviteFriends, если tripType friends; иначе tripType.
- departure -> budget.
- tripGoal -> departure.
- dates -> tripGoal.
- routePlanning -> dates.
- transport -> routePlanning.
- placeholder -> transport.

Skip:

- inviteFriends -> budget.
- budget -> departure.

## Старый OnboardingTour

Файл: `client/src/components/OnboardingTour.tsx`.

Это не новый trip onboarding, а tour по существующему chat/dashboard UI.

Где используется:

- `ChatScreen.tsx` импортирует `OnboardingTour` и `useOnboardingControls`.
- При первом заходе, если `localStorage["vandrouka.onboarding.done"] !== "1"`, тур стартует через 400ms.
- `SettingsScreen.tsx` может сбросить этот key и отправить пользователя в `/dashboard/chat`.

Элементы тура:

- `trip-switcher`,
- `chat-composer`,
- `chat-chips`,
- `sidebar-planner`,
- `sidebar-map`,
- `sidebar-estimates`.

Механика:

- Ищет элементы по `data-tour-id`.
- Рисует spotlight и tooltip через portal в `document.body`.
- На mobile скрытые sidebar items автоматически пропускаются.
- Keyboard: Escape = finish skipped, Right/Enter = next, Left = previous.
- Finish пишет `vandrouka.onboarding.done = "1"` в localStorage.

Риск:

- Имя localStorage key выглядит общим. Если новый trip onboarding тоже будет иметь done/draft flags, использовать другой key, чтобы не конфликтовать со старым tour.

## Локализация

Переводы onboarding есть минимум в:

- `client/src/i18n/locales/ru/translation.json`.
- `client/src/i18n/locales/en/translation.json`.
- По grep также есть блоки в `be` и `zh`.

Ключи лежат в `onboarding.*`.

Замечания:

- В русском `datesSubtitle` есть слово `timeframe`, стоит перевести.
- Есть неиспользуемые/устаревшие ключи: `saveExit`, `inviteParticipants`, `emailPlaceholder`, `addEmail`, `invalidEmail`, `copyLink`, `linkCopied`, `moreInviteOptions`, `nextStepPlaceholder`, возможно другие.
- Перед релизом прогнать `npm run check:i18n` в `client`.

## Внешние Зависимости

NPM:

- `leaflet`, `@types/leaflet`.
- `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`.
- `lucide-react`.
- `react-i18next`.

Runtime/network:

- OpenStreetMap tiles.
- Nominatim geocoding/reverse geocoding.
- AI provider abstraction.
- Browser geolocation.
- Clipboard API.

Env:

- Если AI не отвечает: проверить provider env, Network response `/api/ai/onboarding`, формат stream.
- `YANDEX_RASP_API_KEY` is used server-side for Yandex Rasp schedules; never expose it as `NEXT_PUBLIC_*`.

## Что Уже Готово

- Полный визуальный wizard на 9 шагов.
- Ветвление solo/friends.
- Моковые приглашения друзей.
- Настройка бюджета.
- Ручной и браузерный выбор departure.
- Кастомный выбор дат.
- Генерация маршрута из базы достопримечательностей.
- Карта с markers/polyline.
- Drag and drop reorder.
- Modal деталей места.
- Inline AI route editing через machine-readable route command.
- Моковый транспорт и summary.
- Переводы EN/RU плюс вероятно BE/ZH.

## Главные Интеграционные Пробелы

1. Persistence:
   - сохранить onboarding draft,
   - переживать refresh,
   - restore draft при повторном входе.

2. Реальная trip creation:
   - создать trip в существующей модели проекта,
   - сохранить route stops,
   - сохранить participants/invites,
   - сохранить budget/dates/transport,
   - после summary переходить в planner по id созданной поездки.

3. User/friends:
   - заменить mocks на реальные контакты/участников,
   - подключить invite link/email,
   - добавить feedback на copy link.

4. Budget:
   - связать валюты и allocation с существующей сметой,
   - решить, хранить ли budget in selected currency или нормализовать в BYN.

5. Route:
   - решить, достаточно ли прямых линий или нужен real routing geometry.
   - связать generated route с planner/map store.
   - обработать пустой маршрут и недоступные images.

6. Transport:
   - Connect onboarding mock segments to Yandex Rasp schedules / booking provider.
   - добавить action handlers для book/open app/help.

7. AI:
   - расширить server context.
   - усилить route command parsing.
   - логировать/debug mode для AI command без утечки персональных данных.

8. Analytics:
   - события step_enter, step_complete, skip, back, route_add/remove/reorder, ai_command_applied.

9. Auth/guest:
   - определить доступность `/onboarding` для guest/logged-in.
   - определить, куда вести после save/exit.

## Known Issues / Риски Для Отладки

- `onSaveExit` передан в layout, но кнопки Save & Exit в UI нет.
- Финальное действие не сохраняет данные, только `console.log("[onboarding] Final trip JSON:", state)`.
- `createEmailInvite` и `emailInvites` пока не используются.
- `onBudgetAllocationChange` передается, но не используется.
- Если пользователь выбирает departure вне Беларуси вручную и geocode возвращает null, source будет `manual`, а route generation fallback-нет координаты на Minsk.
- Route generation зависит от качества `TOP_BELARUS_ATTRACTIONS`; файл сгенерирован, вручную записи не править.
- Route step использует Leaflet напрямую, без shared map abstraction проекта.
- AI route commands зависят от формата ответа модели.
- Transport step перезаписывает `transport.segments` через effect при каждом изменении generated segments.
- `formatDuration` в transport использует английские `h/m`, не i18n.
- Summary duration в RU использует фиксированную строку `{{days}} дн., {{nights}} ночи`, без правильного склонения.
- Старый `OnboardingTour` и новый `/onboarding` используют одинаковое слово onboarding, но не общий state.

## Debug Checklist

### Быстрая ручная проверка

1. Открыть `/onboarding`.
2. Выбрать Solo: должно сразу перейти на Budget.
3. Back с Budget должен вернуть на Trip Type.
4. Выбрать Friends: должно перейти на Invite Friends.
5. Add/Clear friends, проверить selected chips.
6. Skip Invite: переход на Budget.
7. Изменить currency/slider, выбрать no-limit/use-budget.
8. На Departure ввести `Brest, Belarus`, нажать Enter/blur.
9. Проверить, что карта/label обновились.
10. Выбрать цель `Castles`.
11. Выбрать даты, проверить duration.
12. На Route Planning проверить markers, reorder, remove, add discover place, modal.
13. Спросить Алесю: `Add Mir Castle` или `Убери первую точку`.
14. Проверить, поменялся ли route list.
15. На Transport выбрать train/bus/mixed, раскрыть segments.
16. На Summary проверить destinations/dates/participants.
17. Нажать `Go to planner`, проверить console с final JSON и переход.

### Проверка внешних сервисов

- AI env uses OpenRouter primary model variables and Groq fallback variables.
- Если карта пустая: проверить Leaflet CSS, tile requests, container size.
- Если geocode не работает: проверить запросы к Nominatim и country bounds.
- Если images не грузятся: проверить Wikimedia URL и fallback display.

### Проверка i18n

- Переключить язык EN/RU.
- Проверить route modal, transport actions, summary.
- Прогнать `npm run check:i18n` из `client`.

### Проверка типов/линта

Рекомендуемые команды из `client`:

```bash
npm run type-check
npm run lint
npm run check:i18n
```

## Рекомендованный План Интеграции

1. Ввести `OnboardingDraft` в store/backend и сохранять state после каждого шага.
2. Развести naming: `TripOnboarding` для нового wizard, `OnboardingTour` оставить для интерфейсного тура.
3. Подключить создание trip на summary:
   - route stops -> itinerary/planner route,
   - dates -> trip dates,
   - budget -> estimate settings,
   - friends/email invites -> participants/invitations,
   - transport -> transport preferences/segments.
4. Заменить mocks:
   - friends from users/contacts,
   - invite link from backend,
   - transport from route service.
5. Усилить AI contract:
   - schema validation для route command,
   - ограниченный JSON block,
   - fallback без изменения маршрута при невалидной команде.
6. Добавить tests:
   - unit для `generateRoute`, `parseRouteCommand`, dates helpers,
   - component smoke для navigation,
   - integration/manual for AI stream.
7. Добавить analytics/debug logs только за feature flag.

## Где Смотреть При Будущих Багах

- Не тот шаг/сломалась навигация: `OnboardingFlow.tsx`, `handleNext`, `handleBack`, `handleSkip`.
- Неверный state: `onboardingTypes.ts`, initial state в `OnboardingFlow`.
- AI не учитывает контекст: `OnboardingFlow.alesyaContext`, `OnboardingAlesya.tsx`, `api/ai/onboarding/route.ts`.
- AI меняет маршрут странно: `RoutePlanningStep.tsx`, `parseRouteCommand`, `applyAlesyaRouteCommand`.
- Нет мест/плохие названия: `constants/attractions.ts`, генератор `scripts/convert-places-400.mjs`.
- Карта/геокодинг: `DepartureStep.tsx`, `RoutePlanningStep.tsx`, `lib/mapApi.ts`.
- Транспорт всегда моковый: `TransportStep.tsx`, `makeSegments`.
- Summary не совпадает с выбором: `TripSummaryStep.tsx`.
- Старый тур запускается не там: `OnboardingTour.tsx`, `ChatScreen.tsx`, `SettingsScreen.tsx`, localStorage key `vandrouka.onboarding.done`.
