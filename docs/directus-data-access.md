# Directus data access classification

The local `public` schema contains 27 application tables. Directus starts with public role access disabled and must import only this initial allowlist.

| Classification | Tables / objects | Directus access |
| --- | --- | --- |
| Content, editable without delete | `news_articles`, `location_catalog` | Content Manager: read/create/update for news; read/update for catalog; Administrator only may delete after review |
| Read-only operations | `cms_safe.support_users` view | Database-level safe view only. Directus v12 does not discover this PK-less PostgreSQL view as a collection; expose it later only through an audited wrapper with a deterministic primary key. |
| Read-only catalog support | `location_catalog_photos` | Administrator only; never Public |
| Application/private data | `trips`, `trip_members`, `trip_invites`, `route_*`, `calendar_*`, `budget_*`, `trip_bookings`, `tasks`, `messages`, `message_reads`, `trip_notes`, `friendships`, `friend_invites`, `escort_requests`, `news_articles` body when not content-owned | Not exposed initially; mutations stay in Express |
| Auth/security, never exposed | `users`, `refresh_tokens`, `email_verification_challenges`, `schema_migrations` | No Directus collection permission and no database grant |
| Technical/cache/RAG, never exposed | `knowledge_chunks`, `transport_offers_cache`, `location_catalog_photos` (except Administrator), all `directus_*`, all `cms.*` Payload tables | No non-administrator access |

Composite-key tables (`trip_members`, `trip_invites`, `message_reads`, `budget_categories`, `calendar_day_meta`, `trip_location_selections`, `friendships`) are not suitable Directus collections; v12 warns and ignores them. Do not add surrogate keys solely for CMS without a separate migration proposal.

No public Directus API collection is enabled. The frontend continues to use Express/Next APIs. Any later public content API requires a dedicated read-only role, selected fields only, server-side caching, and no privileged token in the browser.
