import { Providers } from "@/components/Providers";
import { AuthShell } from "./AuthShell";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <AuthShell>{children}</AuthShell>
    </Providers>
  );
}
