import { Suspense } from "react";
import { AuthFormSkeleton } from "@/components/auth/AuthFormSkeleton";
import { createRequestPageMetadata } from "@/lib/seo";
import { ProfileRegistrationFlow } from "@/registration/ProfileRegistrationFlow";

export async function generateMetadata() {
  return {
    ...(await createRequestPageMetadata("/register", "registration.identityTitle", "registration.identitySub")),
    robots: { index: false, follow: false },
  };
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <ProfileRegistrationFlow />
    </Suspense>
  );
}
