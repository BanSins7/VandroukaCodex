import { revalidatePath } from "next/cache";

/**
 * Payload and the public application live in the same Next.js process.
 * Revalidating the root layout refreshes server-rendered metadata and any
 * cached public routes after content editors publish CMS changes.
 */
export function revalidatePublicContent() {
  // Bulk Payload scripts run in a plain Node.js process rather than inside a
  // Next.js request/static-generation context. Their writes are already
  // persisted to Postgres, and the public CMS API is no-store, so attempting
  // revalidatePath there only produces a warning for every imported record.
  if (process.env.BELTRIP_CMS_SKIP_REVALIDATION === "1") return;

  try {
    revalidatePath("/", "layout");
  } catch (error) {
    // Other Payload tooling can also execute outside a Next request context.
    // Keep those writes non-fatal while preserving diagnostics for unexpected
    // revalidation failures during normal runtime.
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("static generation store missing")) return;
    console.warn("[cms] public revalidation skipped", error);
  }
}
