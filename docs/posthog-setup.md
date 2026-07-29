# PostHog setup

Create separate PostHog Cloud projects (or environments) for staging and production. PostHog Cloud avoids adding ClickHouse, Kafka, object storage, workers, monitoring, upgrades, and backup responsibility to this deployment. A later self-host requires a separate capacity and data-residency decision.

Set browser variables in the client runtime and the ingestion key in the Express runtime. `POSTHOG_API_KEY` is an ingestion key, not a Personal API Key; no Personal API Key is currently required.

```env
NEXT_PUBLIC_POSTHOG_ENABLED=true
NEXT_PUBLIC_POSTHOG_KEY=phc_...
NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
NEXT_PUBLIC_POSTHOG_SESSION_REPLAY=false
POSTHOG_ENABLED=true
POSTHOG_API_KEY=phc_...
POSTHOG_HOST=https://us.i.posthog.com
```

The browser SDK starts only in production, after the existing cookie banner records `accepted`; it is disabled in local development and tests. Calls go through `client/src/analytics`, not directly through UI components. Express server capture is best-effort and never delays a response. After identity changes, only the stable internal user id is used as `distinct_id`; email is never used as identity.

Enable session replay only after a privacy approval. It is off by default, has all text and element attributes masked, records no canvas, and is stopped on admin/auth/reset routes. Extend block selectors for every future payment, API-key, chat, and rich-text surface before rollout.
