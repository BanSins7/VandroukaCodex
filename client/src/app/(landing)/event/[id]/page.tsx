import { LandingEventDetail } from "@/landing/LandingEventDetail";
import { getEventById } from "@/landing/data/eventsData";
import { localizeEvent } from "@/i18n/eventLocalization";
import { createPageMetadata, requestAppLocale } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const locale = await requestAppLocale();
  const source = getEventById(id);
  const event = source ? localizeEvent(source, locale) : null;
  return createPageMetadata(`/event/${id}`, event?.title, event?.description, locale);
}

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LandingEventDetail id={id} />;
}
