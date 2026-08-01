# Prompt 09: groups, invites, and curator design

## Scope and ownership

Trip Workspace owns membership, group lifecycle, invite state, role-scoped access, and realtime revocation. Auth keeps only the safe post-login redirect. Payload admin owns curator assignment. Friend invites, payment entitlement, production deployment, and prompt 05 catalog work are excluded.

## Data model

Append-only migration `031_group_roles_curator_invites.sql` keeps all memberships and the legacy invite table. It normalizes each trip owner as the sole organizer without deleting membership rows, adds an explicit active/closed/archived group state, creates a canonical companion invite lifecycle with opaque hashed tokens, member-only role, expiry and response metadata, and adds curator assignments plus a trip-group audit stream. Migration `032_group_chat_author_role.sql` separately adds persisted author attribution so databases that applied an earlier form of 031 are repaired without rewriting migration history. Legacy rows are copied without exposing their raw tokens and must be resent before use. New identifier columns use text while trip/user foreign-key columns are created compatibly with either the UUID or TEXT production baseline.

An active unexpired pending invite reserves one of eight participant slots. The count is owner/accepted membership rows plus active pending reservations. Invite creation and acceptance lock the trip row and recalculate the count inside one transaction. A repeated addressed invite rotates the token and expiry on the existing record instead of creating another reservation. Legacy groups above eight remain intact and are reported as blocked for new members.

## Authorization and API

A centralized capability matrix maps organizer, member, curator, and outsider to group-management, trip mutation, chat, route, calendar, and budget capabilities. Server routes request capabilities through one access helper. Closed or archived groups allow permitted reads but deny collaborative mutations.

Public invite inspection returns a minimal trip summary. Authenticated accept and decline use the token hash, validate status/expiry and normalized addressed email, and are idempotent for the same user. The legacy join-by-trip endpoint fails closed. Organizer-only endpoints create, resend, revoke, close, archive, restore, and remove; members may leave only themselves. Every lifecycle mutation is audited and broadcast. Membership or curator revocation actively closes matching WebSocket clients.

Curator assignment is an authenticated Payload admin operation. Assignments have explicit start/end/status. Active curators can list only assigned trips, read trip summary/chat/route/calendar/budget, and post visibly attributed advice messages. They cannot mutate planning data, enumerate other trips, or inherit profile/friend/payment access.

## UI and errors

The invite landing loads its safe summary before authentication, then exposes explicit accept and decline actions. Authentication/profile completion preserves the locale-aware invite redirect. Organizer group screens show used/reserved slots, full invite history, copy/resend/revoke controls, and close/archive confirmation. Members see leave without organizer controls. Curators receive a badge and disabled/read-only explanations.

Expired, revoked, declined, wrong-email, closed-group, and capacity failures use stable error codes so the client can localize them. Email delivery failure is visible and never converts a pending invite into membership or fake success.

## Verification

Automated contract tests cover the permission matrix, hashed-token lifecycle, idempotency, wrong email, expiry/revoke, reservation release, concurrent last-slot acceptance, member removal/leave, group close/archive, curator scope/revocation, legacy over-capacity preservation, and auth redirect. Required gates are server/client type checks and builds, i18n, Alesya regression for shared chat, `qa:api`, and invite/member/curator E2E where the isolated QA environment is available.
