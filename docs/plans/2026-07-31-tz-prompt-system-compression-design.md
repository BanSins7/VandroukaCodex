# TZ prompt system compression design

## Goal

Reduce repeated Codex context and stale instructions without weakening product, safety, data, authorization, migration, concurrency, localization, or acceptance contracts.

## Chosen approach

Use layered instructions:

1. Root `AGENTS.md`: concise durable repository rules, ownership, critical invariants, and test routing.
2. Referenced contracts: detailed subsystem and historical material read only when relevant.
3. Package prompts: task-local goal, scope, invariants, deliverables, focused acceptance, and package-specific checks.
4. Traceability matrix: complete requirement/evidence ledger, not routine task context.

This follows Codex guidance to keep `AGENTS.md` short and practical, move task-specific detail to referenced files or skills, and structure prompts around goal, context, constraints, and completion criteria.

## File changes

- Shorten `AGENTS.md` below the default 32 KiB instruction-discovery limit. Move the historical integration ledger to a referenced document; preserve all active contracts.
- Convert `docs/tz-remediation-prompts/00_README.md` into a compact package dispatcher with current status and invocation rules.
- Reduce `01_GLOBAL_EXECUTION_CONTRACT.md` to a compatibility wrapper. It must not duplicate automatically loaded `AGENTS.md`.
- Mark `02` as reference/setup material, not a per-task prompt.
- Mark completed packages `03` and `04` as completed with evidence and regression-only instructions.
- Normalize active package prompts to: goal, scope, invariants, deliverables, focused acceptance, focused checks.
- Keep package dependencies, migration reservations, exact bounds, state enums, role rules, data ownership, provider truthfulness, persistence, idempotency, concurrency, and negative tests.
- Keep `20_FINAL_INTEGRATION_E2E.md` as the full integration gate, using `npm run qa:release` for the common automated suite.
- Keep `21_TRACEABILITY_MATRIX.md` as the complete coverage ledger and update completed package evidence.
- Add a local prompt-contract check for required files, critical invariant markers, stale paths, completed-package status, and size budgets.

## Compression rules

Remove:

- repeated repository startup, safety, git, and generic test instructions already owned by `AGENTS.md`;
- repeated acceptance text that restates an invariant;
- generic UI state lists unless a package adds unique behavior;
- prose adjectives and explanations that do not change implementation or verification;
- obsolete paths, baseline instructions, and unavailable-tool recommendations.

Preserve exactly where applicable:

- commands, paths, URLs, environment variables, model IDs, dates, numeric limits, enums, role names, migration IDs, provider names, and code blocks;
- package-specific tests and failure behavior;
- explicit exclusions and ownership boundaries.

## Verification

- Compare pre/post byte and word counts.
- Run the prompt-contract checker.
- Run `npm run qa:codex-policy` because Codex-facing instructions change.
- Run `git diff --check` and inspect the complete scoped diff.
- Confirm unrelated working-tree files remain unstaged and unchanged.
- Review each traceability row against its target package after compression.

## Expected result

Routine package execution loads `AGENTS.md` automatically and receives one compact package prompt. Completed/setup/index files no longer enter ordinary task context. Context is smaller and less contradictory while critical acceptance criteria remain explicit and mechanically checked.
