import { createRequestPageMetadata } from "@/lib/seo";
import { LandingJournal } from "@/landing/LandingJournal";

export const generateMetadata = () =>
  createRequestPageMetadata("/journal", "journal.title", "journal.subtitle");

export default function JournalPage() {
  return <LandingJournal />;
}
