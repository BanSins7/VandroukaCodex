import type { OnboardingParticipant, OnboardingEmailInvite } from "./onboardingTypes";

export const INITIAL_PARTICIPANTS: OnboardingParticipant[] = [
  {
    id: "p-anna",
    name: "Anna Kravtsova",
    email: "anna@example.com",
    presence: "online",
  },
  {
    id: "p-denis",
    name: "Denis Volkov",
    email: "denis@example.com",
    presence: "offline",
  },
];

export const SUGGESTED_FRIENDS: OnboardingParticipant[] = [
  {
    id: "s-alex",
    name: "Alex Rivera",
    username: "@arivera",
    presence: "online",
  },
  {
    id: "s-sarah",
    name: "Sarah Chen",
    username: "@schen_travels",
    presence: "offline",
  },
];

export const MOCK_INVITE_LINK = "https://vandrouka.app/invite/demo-trip";

export function createEmailInvite(email: string): OnboardingEmailInvite {
  return { id: `email-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, email };
}
