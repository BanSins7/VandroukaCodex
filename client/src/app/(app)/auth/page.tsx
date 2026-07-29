import { AuthScreenClient } from "@/components/screens/AuthScreenClient";
import { createRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createRequestPageMetadata("/auth", "auth.loginHeading", "auth.loginSub")),
    robots: { index: false, follow: true },
  };
}

export default function AuthPage() {
  return <AuthScreenClient />;
}
