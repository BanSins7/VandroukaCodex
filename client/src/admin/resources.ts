import "server-only";

import { hasPublishableCatalogPhotoSql } from "./catalogPhoto";
import { RESOURCE_ROLE_POLICY, type AdminRole } from "./rolePolicy";

export const ADMIN_RESOURCES = [
  "users",
  "trips",
  "messages",
  "members",
  "invites",
  "friends",
  "bookings",
  "notifications",
  "escort-requests",
  "partner-requests",
  "billing-payments",
  "billing-subscriptions",
  "news",
  "catalog",
  "rag-health",
  "audit",
] as const;

export type AdminResource = (typeof ADMIN_RESOURCES)[number];

type ResourceDefinition = {
  roles: readonly AdminRole[];
  select: string;
  count: string;
  search?: string;
  group?: string;
  order: string;
};


export const RESOURCE_DEFINITIONS: Record<AdminResource, ResourceDefinition> = {
  users: {
    roles: RESOURCE_ROLE_POLICY["users"],
    select: `SELECT id, email, name, is_verified, profile_complete, onboarding_step,
                    created_at, updated_at, deleted_at
             FROM public.users`,
    count: "SELECT count(*)::int AS total FROM public.users",
    search: "(email ILIKE $1 OR name ILIKE $1 OR id::text ILIKE $1)",
    order: "created_at DESC",
  },
  trips: {
    roles: RESOURCE_ROLE_POLICY["trips"],
    select: `SELECT t.id, t.name, u.email AS owner_email,
                    to_char(t.start_date::date, 'YYYY-MM-DD') AS start_date,
                    to_char(t.end_date::date, 'YYYY-MM-DD') AS end_date,
                    t.total_budget, t.currency, t.workspace_mode, t.created_at, t.updated_at,
                    (SELECT count(*)::int FROM public.trip_members m WHERE m.trip_id=t.id) AS members,
                    (SELECT count(*)::int FROM public.route_stops s WHERE s.trip_id=t.id) AS route_stops,
                    (SELECT count(*)::int FROM public.admin_trip_tasks k WHERE k.trip_id=t.id) AS tasks
             FROM public.trips t LEFT JOIN public.users u ON u.id=t.owner_id`,
    count: "SELECT count(*)::int AS total FROM public.trips",
    search: "(t.name ILIKE $1 OR u.email ILIKE $1 OR t.id::text ILIKE $1)",
    order: "t.created_at DESC",
  },
  messages: {
    roles: RESOURCE_ROLE_POLICY["messages"],
    select: `SELECT m.id, t.name AS trip, m.user_name AS author, u.email AS author_email,
                    m.text, m.type, m.is_deleted, m.created_at, m.edited_at
             FROM public.messages m
             LEFT JOIN public.trips t ON t.id=m.trip_id
             LEFT JOIN public.users u ON u.id=m.user_id`,
    count: "SELECT count(*)::int AS total FROM public.messages",
    search: "(m.text ILIKE $1 OR m.user_name ILIKE $1 OR u.email ILIKE $1 OR t.name ILIKE $1)",
    order: "m.created_at DESC",
  },
  members: {
    roles: RESOURCE_ROLE_POLICY["members"],
    select: `SELECT m.trip_id, t.name AS trip, m.user_id, u.email, u.name, m.role, m.status,
                    m.location, m.joined_at
             FROM public.trip_members m
             JOIN public.trips t ON t.id=m.trip_id
             JOIN public.users u ON u.id=m.user_id`,
    count: "SELECT count(*)::int AS total FROM public.trip_members",
    search: "(t.name ILIKE $1 OR u.email ILIKE $1 OR u.name ILIKE $1)",
    order: "m.joined_at DESC",
  },
  invites: {
    roles: RESOURCE_ROLE_POLICY["invites"],
    select: `SELECT i.trip_id, t.name AS trip, i.email, i.status, i.sent_at
             FROM public.trip_invites i JOIN public.trips t ON t.id=i.trip_id`,
    count: "SELECT count(*)::int AS total FROM public.trip_invites",
    search: "(t.name ILIKE $1 OR i.email ILIKE $1)",
    order: "i.sent_at DESC",
  },
  friends: {
    roles: RESOURCE_ROLE_POLICY["friends"],
    select: `SELECT f.user_id, u.email AS user_email, f.friend_id, friend.email AS friend_email,
                    f.note, f.shared_count, f.created_at
             FROM public.friendships f
             JOIN public.users u ON u.id=f.user_id
             JOIN public.users friend ON friend.id=f.friend_id`,
    count: "SELECT count(*)::int AS total FROM public.friendships",
    search: "(u.email ILIKE $1 OR friend.email ILIKE $1 OR f.note ILIKE $1)",
    order: "f.created_at DESC",
  },
  bookings: {
    roles: RESOURCE_ROLE_POLICY["bookings"],
    select: `SELECT b.id, b.trip_id, t.name AS trip, b.type, b.category, b.title,
                    b.description, b.amount, b.currency, payer.email AS paid_by_email,
                    b.split_with, b.status, b.transport_mode, b.offer_id,
                    b.created_at, b.updated_at
             FROM public.trip_bookings b
             LEFT JOIN public.trips t ON t.id=b.trip_id
             LEFT JOIN public.users payer ON payer.id=b.paid_by`,
    count: "SELECT count(*)::int AS total FROM public.trip_bookings",
    search: "(b.id::text ILIKE $1 OR t.name ILIKE $1 OR b.title ILIKE $1 OR b.category ILIKE $1 OR payer.email ILIKE $1)",
    order: "b.created_at DESC",
  },
  notifications: {
    roles: RESOURCE_ROLE_POLICY["notifications"],
    select: `SELECT n.id, n.user_id, u.email AS user_email, n.trip_id, t.name AS trip,
                    n.type, n.title, n.message, n.action_url, n.read_at,
                    n.email_sent_at, n.email_error, n.event_at, n.created_at
             FROM public.user_notifications n
             JOIN public.users u ON u.id=n.user_id
             LEFT JOIN public.trips t ON t.id=n.trip_id`,
    count: "SELECT count(*)::int AS total FROM public.user_notifications",
    search: "(n.id ILIKE $1 OR u.email ILIKE $1 OR n.title ILIKE $1 OR n.message ILIKE $1 OR t.name ILIKE $1)",
    order: "n.created_at DESC",
  },
  "escort-requests": {
    roles: RESOURCE_ROLE_POLICY["escort-requests"],
    select: `SELECT e.id, e.subtype, e.trip_id, t.name AS trip, e.requester_user_id,
                    requester.email AS requester_email, e.status, e.comment, e.created_at, e.updated_at
             FROM public.escort_requests e
             LEFT JOIN public.trips t ON t.id=e.trip_id
             LEFT JOIN public.users requester ON requester.id=e.requester_user_id`,
    count: "SELECT count(*)::int AS total FROM public.escort_requests",
    search: "(e.id::text ILIKE $1 OR e.subtype ILIKE $1 OR t.name ILIKE $1 OR requester.email ILIKE $1 OR e.comment ILIKE $1)",
    order: "e.created_at DESC",
  },

  "partner-requests": {
    roles: RESOURCE_ROLE_POLICY["partner-requests"],
    select: `SELECT id, request_type, object_name, object_category, address,
                    event_name, event_datetime, venue, event_category, participation_cost,
                    contact_name, phone, email, description, official_url, photo_url,
                    status, created_at, updated_at
             FROM public.partner_requests`,
    count: "SELECT count(*)::int AS total FROM public.partner_requests",
    search: "(id ILIKE $1 OR object_name ILIKE $1 OR event_name ILIKE $1 OR contact_name ILIKE $1 OR email ILIKE $1 OR address ILIKE $1 OR venue ILIKE $1)",
    order: "created_at DESC",
  },
  "billing-payments": {
    roles: RESOURCE_ROLE_POLICY["billing-payments"],
    select: `SELECT p.id, u.email AS user_email, t.name AS trip, p.target_kind,
                    p.plan_tier, p.billing_period, p.payment_method, p.provider,
                    (p.amount_minor::numeric / 100) AS amount, p.currency, p.status,
                    p.created_at, p.paid_at, p.refunded_at
             FROM public.billing_payments p
             LEFT JOIN public.users u ON u.id=p.user_id
             LEFT JOIN public.trips t ON t.id=p.trip_id`,
    count: "SELECT count(*)::int AS total FROM public.billing_payments",
    search: "(p.id ILIKE $1 OR u.email ILIKE $1 OR t.name ILIKE $1 OR p.status ILIKE $1 OR p.plan_tier ILIKE $1)",
    order: "p.created_at DESC",
  },
  "billing-subscriptions": {
    roles: RESOURCE_ROLE_POLICY["billing-subscriptions"],
    select: `SELECT s.id, s.subject_kind, u.email AS user_email, t.name AS trip,
                    s.tier, s.status, s.current_period_start, s.current_period_end,
                    s.auto_renew, s.source_payment_id, s.created_at, s.cancelled_at
             FROM public.billing_subscriptions s
             LEFT JOIN public.users u ON u.id=s.user_id
             LEFT JOIN public.trips t ON t.id=s.trip_id`,
    count: "SELECT count(*)::int AS total FROM public.billing_subscriptions",
    search: "(s.id ILIKE $1 OR u.email ILIKE $1 OR t.name ILIKE $1 OR s.status ILIKE $1 OR s.tier ILIKE $1)",
    order: "s.created_at DESC",
  },
  news: {
    roles: RESOURCE_ROLE_POLICY["news"],
    select: `SELECT id, tag, title, summary, image, published_at, is_published, position
             FROM public.news_articles`,
    count: "SELECT count(*)::int AS total FROM public.news_articles",
    search: "(title ILIKE $1 OR summary ILIKE $1 OR tag ILIKE $1)",
    order: "position ASC, published_at DESC",
  },
  catalog: {
    roles: RESOURCE_ROLE_POLICY["catalog"],
    select: `SELECT l.id, l.name, l.name_ru, l.name_en, l.name_be, l.name_zh,
                    l.description, l.description_ru, l.description_en, l.description_be, l.description_zh,
                    l.locale_fallbacks, l.category, l.source_category, l.city, l.region, l.address,
                    l.theme_tags, l.aliases, l.unesco_status, l.protected_area_tags, l.alesya_enabled, l.catalog_version,
                    l.geocoding_source, l.rating,
                    l.price, l.entry_fee, l.entry_fee_usd, l.entry_fee_eur, l.entry_fee_cny, l.duration, l.duration_max_minutes, l.image, l.lat, l.lng, l.is_active,
                    l.content_status, l.source_url, l.source_reference, l.source_fetched_at,
                    l.source_verified_at, l.last_verified_at, l.stale_after,
                    l.rag_status, l.rag_indexed_at, l.moderated_by, l.moderated_at,
                    l.rating_source_url, l.rating_scale, l.rating_count, l.rating_verified_at,
                    l.duration_minutes, l.duration_source, l.duration_verified_at,
                    l.entry_fee_source_url, l.entry_fee_source_reference, l.entry_fee_verified_at,
                    l.working_hours, l.working_hours_source_url, l.working_hours_source_reference,
                    l.working_hours_verified_at,
                    l.photo_source_url, l.photo_attribution, l.photo_license_code,
                    l.photo_license_url, l.photo_verified_at, l.photo_approved,
                    ${hasPublishableCatalogPhotoSql("l", "p")} AS has_photo,
                    (SELECT count(*)::int FROM public.location_catalog_photo_candidates pc WHERE pc.catalog_id=l.id AND pc.status='candidate') AS photo_candidates
             FROM public.location_catalog l`,
    count: "SELECT count(*)::int AS total FROM public.location_catalog",
    search: "(l.name ILIKE $1 OR l.name_en ILIKE $1 OR l.city ILIKE $1 OR l.region ILIKE $1 OR l.id::text ILIKE $1 OR EXISTS (SELECT 1 FROM unnest(COALESCE(l.aliases, ARRAY[]::text[])) a WHERE a ILIKE $1))",
    order: "l.is_active DESC, l.name ASC",
  },
  "rag-health": {
    roles: RESOURCE_ROLE_POLICY["rag-health"],
    select: `SELECT source, count(*)::int AS chunks, max(updated_at) AS last_updated
             FROM public.knowledge_chunks`,
    count: "SELECT count(DISTINCT source)::int AS total FROM public.knowledge_chunks",
    search: "source ILIKE $1",
    group: "source",
    order: "source ASC",
  },
  audit: {
    roles: RESOURCE_ROLE_POLICY["audit"],
    select: `SELECT id, admin_email, admin_role, action, resource, resource_id, created_at
             FROM public.admin_audit_log`,
    count: "SELECT count(*)::int AS total FROM public.admin_audit_log",
    search: "(admin_email ILIKE $1 OR action ILIKE $1 OR resource ILIKE $1 OR resource_id ILIKE $1)",
    order: "created_at DESC",
  },
};
