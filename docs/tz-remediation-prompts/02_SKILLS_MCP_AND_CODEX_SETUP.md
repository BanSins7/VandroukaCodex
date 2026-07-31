# Codex skills, MCP, rules и hooks для этой программы

Статус: reference/setup. Project-local safety policy реализована в `ea3b9d3`; обычным пакетам этот файл не передавать.

## Правила

- Используй только skills/tools, реально доступные в текущем сеансе; прочитай выбранный `SKILL.md` полностью.
- `openai-docs` — только для актуальных вопросов Codex/OpenAI и только по официальным источникам.
- Browser/Playwright — localhost и изолированный QA; реальные cookies/accounts запрещены.
- Reproducible regression сохраняй в `qa/e2e`, а не только в exploratory browser-сеансе.
- MCP подключай только для необходимого внешнего контекста. Routine work не требует PostgreSQL, email, Slack/Teams, VPS или arbitrary-search MCP.
- Local `git` достаточен для diff/commit; GitHub integration нужна только для CI/PR/security задач.
- Community skill сначала проверяй на scripts, network/write scope и secret handling.

## Project policy

- Rules: `.codex/rules/vandrouka.rules`.
- Проверка: `npm run qa:codex-policy`.
- Не переносить project policy в global Codex profile.
- Hooks — только отдельным reviewed change set: local-only, deterministic, fast, no file edits, no hidden failures.
- Repeated stable workflow выносить в skill; предметную спецификацию оставлять в versioned package MD.

## Источники

- [Codex manual](https://developers.openai.com/codex/codex-manual.md)
- [Prompting Codex](https://learn.chatgpt.com/docs/prompting)
- [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Rules](https://learn.chatgpt.com/docs/agent-configuration/rules)
- [Hooks](https://learn.chatgpt.com/docs/hooks)
- [MCP](https://learn.chatgpt.com/docs/extend/mcp)
- [Build skills](https://learn.chatgpt.com/docs/build-skills)
