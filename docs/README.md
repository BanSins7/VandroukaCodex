# Documentation

Rules for every change are in [AGENTS.md](../AGENTS.md). Everything else is here. Keep the root free of notes, change lists and patch folders: a change is described in its commit and in the [integration ledger](integration-ledger.md).

## Work on the code

- [testing.md](testing.md): all tests, when to run them, the release gate
- [local-qa-environment.md](local-qa-environment.md): the isolated test stack and its fixtures
- [load-testing.md](load-testing.md): load tests with many users
- [codex-local-tooling.md](codex-local-tooling.md): agent rules of this repository
- [integration-ledger.md](integration-ledger.md): history of behaviour changes

## Contracts

- [contracts/trips.md](contracts/trips.md): trips, groups, sharing, guest planner, transport, responsive shell
- [contracts/catalog-and-events.md](contracts/catalog-and-events.md), [catalog-content-rights.md](catalog-content-rights.md): places, photo rights, events, imports
- [contracts/admin-and-cms.md](contracts/admin-and-cms.md), [canonical-frontend-and-cms.md](canonical-frontend-and-cms.md): admin panel and site content
- [contracts/localization.md](contracts/localization.md): four languages, e-mails, PDF
- [ALESYA_GUARDRAILS.md](ALESYA_GUARDRAILS.md), [contracts/alesya.md](contracts/alesya.md): the AI guide
- [contracts/billing.md](contracts/billing.md), [billing-webpay.md](billing-webpay.md): tariffs and payment
- [contracts/product-decisions.md](contracts/product-decisions.md): decisions that must not be undone

## Operate

- [production-deployment-runbook.md](production-deployment-runbook.md): release, rollback, checks, secrets
- [admin-payload-deployment.md](admin-payload-deployment.md): admin panel setup and accounts
- [belarus-travel-import.md](belarus-travel-import.md): catalog import
- [posthog-setup.md](posthog-setup.md), [analytics-privacy.md](analytics-privacy.md), [analytics-event-taxonomy.md](analytics-event-taxonomy.md): analytics
- [webpay-site-readiness.md](webpay-site-readiness.md), [webpay-official-assets.md](webpay-official-assets.md): WebPay requirements

## Product tasks and history

- [TZ_SHOW_READINESS_AUDIT.md](TZ_SHOW_READINESS_AUDIT.md): the specification checked point by point, August 2026
- [tz-remediation-prompts/](tz-remediation-prompts/00_README.md), [plans/](plans), [qa/](qa): work packages and their designs
- [ai-and-onboarding-cost-audit.md](ai-and-onboarding-cost-audit.md): cost of model calls
