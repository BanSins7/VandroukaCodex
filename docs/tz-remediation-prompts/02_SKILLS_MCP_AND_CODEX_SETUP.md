# Codex skills, MCP, rules и hooks для этой программы

## Цель

Настроить минимальный, проверяемый и безопасный инструментарий. Больше MCP не означает лучше: каждый сервер увеличивает поверхность доступа и объем контекста.

## Обязательные уже доступные skills

### `openai-docs`

Использовать, когда исполнитель меняет инструкции Codex, `AGENTS.md`, skills, MCP, rules или hooks. Источником должны быть официальные документы OpenAI, а не случайные prompt-репозитории.

### `browser:control-in-app-browser`

Основной инструмент интерактивной локальной QA:

- открыть `http://127.0.0.1:3000`;
- проверить responsive layout;
- выполнить реальные клики/формы;
- проверить network/console;
- сделать screenshots;
- держать два контекста для organizer/member.

Использовать только против localhost/изолированного QA. Не входить в production-аккаунты.

### `chrome:control-chrome`

Применять только когда нужен существующий Chrome state или расширение. Для обычной воспроизводимой E2E-проверки предпочтительнее Playwright test runner или in-app Browser.

### `computer-use:computer-use`

Использовать для ручной проверки локального Safari/Firefox или desktop-only поведения, которое не покрывает браузерный connector. Не использовать, если задачу надежнее решает API/CLI.

### `caveman-review` / `caveman-commit`

Допустимы как финальный сжатый review/commit helper. Они не заменяют тесты и не определяют acceptance.

## Skills, которые не надо устанавливать вслепую

- Старый репозиторий `openai/skills` помечен deprecated; текущие примеры и плагины находятся в [`openai/plugins`](https://github.com/openai/plugins).
- Любой community skill сначала прочитать полностью, проверить scripts/assets, сетевые вызовы и write scope.
- Не устанавливать skill только потому, что его название совпадает с задачей.
- Не давать стороннему skill production credentials.

## Рекомендуемый MCP-набор

### 1. OpenAI Developer Docs MCP — опционально, read-only

Нужен только для актуальных вопросов по Codex/OpenAI:

```bash
codex mcp add openaiDeveloperDocs --url https://developers.openai.com/mcp
codex mcp list
```

Если уже есть `openai-docs` skill и вопрос не про OpenAI API, MCP можно не добавлять.

### 2. Playwright MCP — опционально для exploratory QA

Официальный сервер: [`microsoft/playwright-mcp`](https://github.com/microsoft/playwright-mcp).

```bash
codex mcp add playwright npx "@playwright/mcp@latest"
```

Ограничения:

- разрешать только `127.0.0.1`, `localhost` и необходимые локальные порты;
- не включать unrestricted file access;
- не передавать реальные cookies;
- не считать MCP security boundary;
- для стабильной регрессии сохранять сценарий в существующем `qa/e2e`, а не оставлять только ручной MCP-сеанс.

Playwright MCP полезен для исследовательской проверки и локаторов. Для массового повторяемого прогона использовать `npm run qa:e2e`.

### 3. GitHub MCP — необязателен

Официальный сервер: [`github/github-mcp-server`](https://github.com/github/github-mcp-server).

Нужен только если пакет должен читать CI/PR/code-security из GitHub. Для локальных commit/diff достаточно `git`, для PR — `gh`.

Если подключать:

- начать с read-only;
- включить только toolsets `repos,pull_requests,actions,code_security`;
- не давать issues/discussions/write tools без отдельной задачи;
- не хранить PAT в репозитории;
- использовать минимальный fine-grained token.

## MCP, которые этой программе не нужны

- Прямой PostgreSQL MCP: риск случайного подключения к production выше пользы; тесты должны использовать изолированную QA БД и штатный server layer.
- Email/Slack/Teams MCP: уведомления проверяются mail sink/fake transport, а не отправкой реальным людям.
- Figma MCP: ТЗ требует функциональное доведение существующего UI, а не новый дизайн-файл.
- Remote shell/VPS MCP: production-деплой запрещен.
- Arbitrary web-search MCP: volatile данные приложения проверяются через существующие provider adapters и deterministic fakes.

## Рекомендуемые `.codex/rules`

Перед созданием rules прочитать официальную документацию и проверить каждое правило:

```bash
codex execpolicy check --pretty \
  --rules .codex/rules/vandrouka.rules \
  -- deploy.sh
```

Целевая политика:

- `forbid`: `deploy.sh`, `ssh` на production VPS, `scp`/`rsync` в production paths, force push;
- `prompt`: destructive SQL, migration against non-QA database, external email send;
- `allow`: type-check, lint, build, локальные QA-команды, read-only git;
- нельзя запрещать обычную разработку широким pattern, который легко обойти или случайно блокирует test runner.

Rules — дополнительная страховка, а не замена ограничениям промпта.

## Рекомендуемые hooks

Hooks добавлять только после code review и в отдельном коммите.

Полезные:

- `PreToolUse`: заблокировать production host/path и `.env.production`;
- `PostToolUse`: запускать secret scanner для измененных tracked-файлов;
- `Stop`: `git diff --check`, type-check измененного subsystem, проверка отсутствия незакоммиченных migration collisions.

Требования:

- hook должен быть быстрым и детерминированным;
- не отправлять исходники во внешний сервис;
- понятное сообщение об ошибке и команда ручного воспроизведения;
- не скрывать failure и не менять файлы автоматически;
- сначала проверить на тестовой ветке.

## Репозиторный skill после стабилизации

Не создавать до завершения первых двух пакетов. После того как рабочий процесс доказан, можно использовать `skill-creator` и вынести повторяемый workflow в `.agents/skills/tz-package-runner/`:

- одна задача: принять путь к package prompt;
- проверить baseline/границы;
- выполнить test ladder;
- сформировать evidence report;
- никогда не деплоить и не пушить самостоятельно.

Skill не должен содержать саму предметную спецификацию: спецификация остается в versioned MD этого каталога.

## Правила для `AGENTS.md`

Корневой `AGENTS.md` хранит только долговечные:

- repo map и ownership;
- команды;
- invariants и do-not;
- deployment/security contracts;
- required checks.

Не копировать туда все эти промпты: Codex применяет инструкции по области, а слишком большой root-файл ухудшает сигнал. Для локального subsystem при необходимости создать вложенный `AGENTS.md`, но только если правила действительно отличаются для этой директории.

## Источники

- [Codex manual](https://developers.openai.com/codex/codex-manual.md)
- [Prompting Codex](https://learn.chatgpt.com/docs/prompting)
- [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Rules](https://learn.chatgpt.com/docs/agent-configuration/rules)
- [Hooks](https://learn.chatgpt.com/docs/hooks)
- [MCP](https://learn.chatgpt.com/docs/extend/mcp)
- [Build skills](https://learn.chatgpt.com/docs/build-skills)
- [OpenAI plugins examples](https://github.com/openai/plugins)
- [Playwright MCP](https://github.com/microsoft/playwright-mcp)
- [GitHub MCP Server](https://github.com/github/github-mcp-server)

