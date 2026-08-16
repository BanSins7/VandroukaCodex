export type UserRow = {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  avatar: string | null;
  is_verified: boolean;
  created_at: string;
};

export type TripRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  note: string;
  start_date: string | null;
  end_date: string | null;
  total_budget: string;
  currency: string;
  workspace_mode: string;
  settings_json: unknown;
  route_json: unknown;
  creation_state_json: unknown;
  billing_mode: "unselected" | "organizer" | "individual";
  group_status: "active" | "closed" | "archived";
  group_status_changed_at: string | null;
  group_archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TripMemberRow = {
  trip_id: string;
  user_id: string;
  membership_id: string;
  role: string;
  joined_at: string;
  preferences_json: unknown;
  status: string | null;
  location: string | null;
};

export type TripInviteRow = {
  id: string;
  trip_id: string;
  email: string | null;
  role: "member";
  token_hash: string | null;
  status: string;
  expires_at: string;
  created_by: string | null;
  accepted_by: string | null;
  responded_by: string | null;
  accepted_at: string | null;
  responded_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

export type MessageRow = {
  id: string;
  trip_id: string;
  user_id: string;
  user_name: string;
  user_avatar: string | null;
  text: string;
  type: string;
  author_role: "organizer" | "member" | "curator" | "ai" | "system";
  reply_to: string | null;
  reactions_json: unknown;
  poll_json: unknown;
  attachments_json: unknown;
  created_at: string;
  edited_at: string | null;
  is_deleted: boolean;
  deleted_by: string | null;
  client_message_key: string | null;
  mentions_json: unknown;
};

export type TaskRow = {
  id: string;
  trip_id: string;
  title: string;
  description: string;
  assignee_id: string | null;
  assignee_name: string | null;
  created_by: string;
  completed: boolean;
  completed_at: string | null;
  completed_by: string | null;
  position: number;
  created_at: string;
  updated_at: string;
};

export type TripPermissions = {
  role: "organizer" | "member" | "curator";
  can_edit: boolean;
  can_invite: boolean;
  can_delete: boolean;
  can_leave: boolean;
  can_chat: boolean;
  can_edit_route: boolean;
  can_edit_participant_transport: boolean;
  can_edit_calendar: boolean;
  can_edit_budget: boolean;
  group_status: "active" | "closed" | "archived";
};
