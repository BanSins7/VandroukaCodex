export const ALESYA_ID = "a1e50000-0000-4000-8000-000000000001";
export const ALESYA_NAME = "Алеся";

/** Matches @Алеся, @Alesya, legacy @AI Гид / @AI Guide */
export const ALESYA_MENTION = /@Алеся|@Alesya|@AI[\s\u00a0]?[Гг]ид|@AI[\s\u00a0]?[Gg]uide/ui;

export function stripAlesyaMention(text: string): string {
  return text.replace(ALESYA_MENTION, "").trim();
}
