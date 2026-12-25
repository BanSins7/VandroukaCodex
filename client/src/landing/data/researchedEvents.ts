import { allEvents, type AppEvent } from "./eventsData";
import research from "./eventResearch179.json";

/**
 * The calendar snapshot with research notes, sources and aliases, for Alesya.
 * Server code only: the notes double the size of the snapshot.
 */
export const researchedEvents: AppEvent[] = allEvents.map((event) => ({
  ...(research as unknown as Record<string, Partial<AppEvent>>)[event.id],
  ...event,
}));
