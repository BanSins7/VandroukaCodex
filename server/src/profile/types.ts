export type ProfileRow = {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  is_verified: boolean;
  profile_complete: boolean;
  onboarding_step: number;
  profile_json: Record<string, unknown>;
  preferences_json: Record<string, unknown>;
  notifications_json: Record<string, unknown>;
  privacy_json: Record<string, unknown>;
  billing_json: Record<string, unknown>;
  security_json: Record<string, unknown>;
  support_tickets_json: unknown;
  deleted_at: string | null;
};
