import { Providers } from "@/components/Providers";
import { RegisterShell } from "./RegisterShell";

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <RegisterShell>{children}</RegisterShell>
    </Providers>
  );
}
