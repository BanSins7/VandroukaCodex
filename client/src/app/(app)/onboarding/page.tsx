import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import OnboardingClient from "./OnboardingClient";

export const metadata: Metadata = {
  ...createPageMetadata("/onboarding", "Onboarding", "Set up your trip with Vandrouka"),
  robots: { index: false, follow: false },
};

export default function OnboardingPage() {
  return <OnboardingClient />;
}
