import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { LandingJournal } from "@/landing/LandingJournal";

export const metadata: Metadata = createPageMetadata("/journal");

export default function JournalPage() {
  return <LandingJournal />;
}
