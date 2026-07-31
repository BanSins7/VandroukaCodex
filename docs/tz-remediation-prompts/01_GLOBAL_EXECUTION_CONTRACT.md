# Глобальный промпт исполнения

Compatibility wrapper для среды, где корневой `AGENTS.md` не обнаруживается автоматически. В обычном Codex-сеансе этот файл не копировать: он дублирует активные repo instructions.

## Цель

Реализуй один переданный пакет как узкий reviewable change set. Сначала проверь актуальный код, status, `origin/deploy`, ownership, relevant contracts и тесты. Сохрани чужие изменения.

## Ограничения

- Не deploy/production/VPS/production data.
- Не реальная или фиктивная оплата; не восстанавливать booking UI.
- Не secrets, tracked `.env`, PII, dumps или uploads.
- Только append-only migrations после проверки свободного номера и UUID/TEXT compatibility.
- Только OpenRouter для model API; exact default `google/gemini-3.1-flash-lite`; без provider/model fallback.
- POI только Беларусь; foreign departure/return/pickup/transit допустимы.
- Не выдумывать координаты, цены, расписания, availability, URLs или successful actions.
- Server persistence и authorization — источник истины; local-only success запрещён.

## Исполнение

1. Зафиксируй owner, scope, exclusions и focused checks.
2. Воспроизведи дефект/отсутствующее требование тестом, когда применимо.
3. Реализуй минимальный vertical slice; валидируй input, roles, retries и concurrency.
4. Запускай малые проверки во время работы и полный затронутый subsystem gate перед отчётом.
5. Обнови contract docs только при фактическом изменении behavior/ownership/migration/provider/test contract.
6. Проверь `git diff --check`, полный diff и отсутствие чужих staged-файлов.

## Отчёт

Укажи результат, изменённые контракты/файлы, выполненные проверки, непроверенное с причиной, migration/compatibility impact и остаточные P0/P1/P2. Не заявляй полный успех без evidence.
