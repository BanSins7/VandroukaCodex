BELTRIP /events card presence + layout animation

Что делает:
- плавное появление новых карточек;
- плавное исчезновение карточек, которые больше не попадают в фильтр/день;
- FLIP-анимация оставшихся карточек при изменении количества;
- поддержка prefers-reduced-motion;
- без сторонних npm-зависимостей.

Применение из C:\vandrouka:
powershell -ExecutionPolicy Bypass -File ".\events_animation_patch\scripts\apply-events-card-animation.ps1"

Проверки:
node qa\verify-events-card-animation.mjs
npm --prefix client run type-check
npm --prefix client run build
