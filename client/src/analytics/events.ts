export type AnalyticsEventMap = {
  landing_page_viewed: { locale: string; acquisition_source?: string };
  page_viewed: { pathname: string; locale: string };
  pricing_viewed: { locale: string };
  signup_completed: { method: "email" | "google" };
  login_completed: { method: "email" | "magic_link" | "google" };
  logout_completed: Record<string, never>;
  onboarding_started: { entry_point: "dashboard" | "post_signup" | "resume" };
  onboarding_step_viewed: { step: string; step_number: number; total_steps: number };
  onboarding_step_completed: { step: string; step_number: number; total_steps: number; duration_seconds: number };
  onboarding_completed: { route_stop_count: number; trip_type: "solo" | "friends" };
  trip_created: { source: "onboarding" | "dashboard" };
};
export type AnalyticsEventName = keyof AnalyticsEventMap;
export type AnalyticsUserProperties = { locale?: string; onboarding_status?: "not_started" | "in_progress" | "completed" };
