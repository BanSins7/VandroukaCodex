import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { ProfileRegistrationFlow } from "@/registration/ProfileRegistrationFlow";

export const metadata: Metadata = {
  ...createPageMetadata("/register", "Profile setup", "Complete your Vandrouka profile to start planning trips."),
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return <ProfileRegistrationFlow />;
}
