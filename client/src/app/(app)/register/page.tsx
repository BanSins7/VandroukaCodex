import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthFormSkeleton } from "@/components/auth/AuthFormSkeleton";
import { createPageMetadata } from "@/lib/seo";
import { ProfileRegistrationFlow } from "@/registration/ProfileRegistrationFlow";

export const metadata: Metadata = {
  ...createPageMetadata("/register", "Profile setup", "Complete your Vandrouka profile to start planning trips."),
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <ProfileRegistrationFlow />
    </Suspense>
  );
}
