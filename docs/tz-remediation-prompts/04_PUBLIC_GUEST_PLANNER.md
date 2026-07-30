# Пакет 04 — публичный гостевой планировщик

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Реализуй предварительный анонимный конструктор маршрута: пользователь без регистрации вводит отправление, пункт/регион поездки, даты, количество людей и бюджет, выбирает не более пяти беларуско-туристических точек и получает несохраняемый маршрут. Регистрация предлагается только для сохранения/совместной работы.

## Владение и границы

Владеет:

- новые public Next routes/components;
- публичный read-only catalog API или узкий anonymous facade;
- guest planner state только в memory/sessionStorage;
- локализация, SEO, accessibility;
- `qa/e2e` гостевого сценария.

Не изменяет onboarding авторизованного пользователя, group roles, budget ledger, Alesya actions, booking и оплату. Не создает trip/user rows для anonymous.

## Функциональный контракт

### Поля

- departure: страна/город/точка, допускается за пределами Беларуси;
- destination/region: только Беларусь как туристическая область;
- start/end date с валидной хронологией;
- travelers: целое число `1..8`;
- total budget: `0..1_000_000 BYN`;
- интересы/категории;
- до пяти POI.

### Маршрут

- POI берутся только из canonical catalog и проходят Belarus bounds;
- foreign departure может быть первой/последней transit-точкой, но не туристической карточкой;
- нет случайной подстановки, `[0,0]`, fake price или fake schedule;
- при недоступности routing provider показывается список и честное degraded-state, а не ложная линия;
- расстояние/время отмечаются как estimate и имеют источник/время обновления;
- бюджет `0` предлагает бесплатные/пешеходные варианты, но не меняет его автоматически;
- максимум пять POI контролируется client и server;
- refresh не создает серверную запись; session recovery допустим только на устройстве.

### Conversion

- CTA «Сохранить маршрут» ведет в auth с безопасным локальным draft token/state;
- после успешной регистрации пользователь явно подтверждает импорт;
- импорт идемпотентен и создает не более одной поездки;
- отмена/истечение draft не создает данные;
- CTA не маскируется под уже выполненное сохранение.

## Безопасность

- публичные endpoints read-only, rate-limited и с bounded query;
- не отдавать embeddings, admin fields, internal source payload;
- sanitize rich content;
- no open redirect в auth return URL;
- sessionStorage payload проходит schema/version validation;
- большие/испорченные payload отклоняются;
- отсутствие cookie consent не мешает базовой функции и не запускает analytics.

## UI/UX

- доступен с landing/header прямой ссылкой;
- один понятный flow, browser back/forward сохраняет шаг;
- keyboard-only, видимые focus states, labels/errors связаны с inputs;
- карта имеет текстовую альтернативу;
- 320px без горизонтального overflow;
- RU/EN полностью, BE/ZH smoke;
- loading/empty/no-result/provider-error/retry.

## Автотесты

1. Anonymous completes route with 1 and 5 POI.
2. Sixth POI rejected client/server.
3. Foreign departure + Belarus POI accepted.
4. Foreign tourist POI rejected.
5. Invalid dates, travelers 0/9, negative and >1M budget.
6. Zero budget behavior.
7. Provider timeout produces degraded honest result.
8. Reload has no DB trip.
9. Save redirects safely; confirmed import exactly once.
10. Tampered/expired draft rejected.
11. Rate limit and oversized query.
12. Accessibility scan and 320/360/390/1024/1440 screenshots.

## Acceptance

- Гость получает полезный маршрут без регистрации.
- В БД нет user/trip/membership rows до подтвержденного импорта.
- Пять точек — жесткий предел.
- Никакой foreign tourist POI.
- Никаких выдуманных цен/расписаний.
- Authenticated onboarding regression зеленый.
- Direct locale URLs, reload и back/forward работают.

## Проверки

```bash
cd client
npm run type-check
npm run check:i18n
npm run lint
npm run build
cd ..
npm run qa:static
npm run qa:api
npm run qa:e2e -- --grep "guest planner"
```

