-- Every foreign key gets an index: without one, deleting a trip, a user or any
-- other parent row scans the whole child table, and so do lookups by that column.
-- Optional references use partial indexes, which stay small.

CREATE INDEX IF NOT EXISTS refresh_tokens_user_id_fk_idx ON refresh_tokens (user_id);

CREATE INDEX IF NOT EXISTS trips_owner_id_fk_idx ON trips (owner_id);

CREATE INDEX IF NOT EXISTS trip_members_user_id_fk_idx ON trip_members (user_id);

CREATE INDEX IF NOT EXISTS trip_bookings_paid_by_fk_idx ON trip_bookings (paid_by);

CREATE INDEX IF NOT EXISTS messages_deleted_by_fk_idx ON messages (deleted_by) WHERE deleted_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_reply_to_fk_idx ON messages (reply_to) WHERE reply_to IS NOT NULL;

CREATE INDEX IF NOT EXISTS message_reads_last_read_message_id_fk_idx ON message_reads (last_read_message_id) WHERE last_read_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS message_reads_user_id_fk_idx ON message_reads (user_id);

CREATE INDEX IF NOT EXISTS route_legs_booked_booking_id_fk_idx ON route_legs (booked_booking_id) WHERE booked_booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS route_legs_from_stop_id_fk_idx ON route_legs (from_stop_id);
CREATE INDEX IF NOT EXISTS route_legs_to_stop_id_fk_idx ON route_legs (to_stop_id);
CREATE INDEX IF NOT EXISTS route_legs_trip_id_fk_idx ON route_legs (trip_id);

CREATE INDEX IF NOT EXISTS budget_expenses_booking_id_fk_idx ON budget_expenses (booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS budget_expenses_created_by_fk_idx ON budget_expenses (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS budget_expenses_paid_by_fk_idx ON budget_expenses (paid_by);
CREATE INDEX IF NOT EXISTS budget_expenses_updated_by_fk_idx ON budget_expenses (updated_by) WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS calendar_events_booking_id_fk_idx ON calendar_events (booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS calendar_events_trip_id_fk_idx ON calendar_events (trip_id);

CREATE INDEX IF NOT EXISTS trip_location_selections_added_by_fk_idx ON trip_location_selections (added_by);
CREATE INDEX IF NOT EXISTS trip_location_selections_catalog_location_id_fk_idx ON trip_location_selections (catalog_location_id);
CREATE INDEX IF NOT EXISTS trip_location_selections_updated_by_fk_idx ON trip_location_selections (updated_by) WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS friend_invites_invitee_id_fk_idx ON friend_invites (invitee_id) WHERE invitee_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS escort_requests_trip_id_fk_idx ON escort_requests (trip_id) WHERE trip_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS email_verification_challenges_user_id_fk_idx ON email_verification_challenges (user_id);

CREATE INDEX IF NOT EXISTS trip_group_invites_accepted_by_fk_idx ON trip_group_invites (accepted_by) WHERE accepted_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS trip_group_invites_created_by_fk_idx ON trip_group_invites (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS trip_group_invites_responded_by_fk_idx ON trip_group_invites (responded_by) WHERE responded_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS trip_curator_assignments_trip_id_fk_idx ON trip_curator_assignments (trip_id);

CREATE INDEX IF NOT EXISTS trip_group_audit_actor_user_id_fk_idx ON trip_group_audit (actor_user_id) WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS participant_travel_plans_membership_id_fk_idx ON participant_travel_plans (membership_id);
CREATE INDEX IF NOT EXISTS participant_travel_plans_user_id_fk_idx ON participant_travel_plans (user_id);

CREATE INDEX IF NOT EXISTS trip_location_selection_audit_actor_user_id_fk_idx ON trip_location_selection_audit (actor_user_id) WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS budget_expense_audit_actor_user_id_fk_idx ON budget_expense_audit (actor_user_id) WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS message_mentions_membership_id_fk_idx ON message_mentions (membership_id) WHERE membership_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS message_mentions_trip_id_fk_idx ON message_mentions (trip_id);

CREATE INDEX IF NOT EXISTS trip_readonly_share_links_created_by_fk_idx ON trip_readonly_share_links (created_by) WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS billing_subscriptions_source_payment_id_fk_idx ON billing_subscriptions (source_payment_id) WHERE source_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS billing_subscriptions_trip_id_fk_idx ON billing_subscriptions (trip_id) WHERE trip_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS billing_subscriptions_user_id_fk_idx ON billing_subscriptions (user_id) WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS billing_audit_log_actor_user_id_fk_idx ON billing_audit_log (actor_user_id) WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS location_catalog_sources_import_run_id_fk_idx ON location_catalog_sources (import_run_id) WHERE import_run_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS location_catalog_photo_history_replaced_by_candidate_id_fk_idx ON location_catalog_photo_history (replaced_by_candidate_id) WHERE replaced_by_candidate_id IS NOT NULL;
