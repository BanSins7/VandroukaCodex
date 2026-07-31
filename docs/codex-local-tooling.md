# Codex local tooling

This repository keeps Codex safeguards project-local. It does not modify a developer's global
`~/.codex` profile, install MCP servers, or store credentials.

## Active policy

`.codex/rules/vandrouka.rules` adds an execution-policy layer for trusted Codex sessions opened in
this repository:

- production deploy, production VPS access, remote copy, and force-push are forbidden;
- ordinary push, direct SQL, migrations, and external email transport tests require approval;
- repository inspection and documented local verification commands are allowed.

Rules supplement `AGENTS.md`; they are not a complete security boundary. Prefix rules can reliably
classify known command prefixes, but they cannot prove the destination database or inspect every
possible shell construction. The global execution contract remains mandatory.

Run the contract checks from the repository root:

```powershell
npm run qa:codex-policy
```

If the Windows app's packaged `codex.exe` cannot be executed from a child shell, point the test at
an executable CLI copy for that session:

```powershell
$env:CODEX_CLI_PATH = "C:\path\to\codex.exe"
npm run qa:codex-policy
```

The test fails with an actionable message when the CLI is unavailable. It never edits Codex config.

## Skills and MCP decisions

- Use the bundled `openai-docs` skill for current OpenAI/Codex documentation.
- Use the bundled in-app Browser for exploratory localhost QA and Playwright for repeatable E2E.
- Do not install Playwright MCP solely for regression runs.
- Do not configure PostgreSQL, email, chat, remote-shell, or arbitrary web-search MCP servers for
  this program.
- Use GitHub MCP only in a separately scoped task that needs remote CI/PR/security data, starting
  read-only and without storing a token in the repository.
- Review every community skill's complete instructions, scripts, assets, network access, and write
  scope before installation.

The repository-specific `tz-package-runner` skill is intentionally deferred until the workflow has
been exercised through the QA-environment package. Product specifications remain in
`docs/tz-remediation-prompts/` rather than being copied into a skill.

## Hooks

No hooks are enabled by this change. Hooks can observe broad tool traffic and must be reviewed and
tested separately before activation. A future hooks change must remain fast and deterministic,
avoid external services and automatic edits, show manual reproduction commands, and protect
production hosts, production environment files, secrets, and migration collisions.

## Official references

- [Codex manual](https://developers.openai.com/codex/codex-manual.md)
- [AGENTS.md guidance](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Rules](https://learn.chatgpt.com/docs/agent-configuration/rules)
- [Hooks](https://learn.chatgpt.com/docs/hooks)
- [MCP](https://learn.chatgpt.com/docs/extend/mcp)
- [Build skills](https://learn.chatgpt.com/docs/build-skills)
