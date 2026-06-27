export const ALESYA_ID = "ai-guide";
export const ALESYA_NAME = "Алеся";

/** Matches @Алеся, @Alesya, legacy @AI Гид / @AI Guide */
export const ALESYA_MENTION = /@Алеся|@Alesya|@AI[\s\u00a0]?[Гг]ид|@AI[\s\u00a0]?[Gg]uide/ui;

export function stripAlesyaMention(text: string): string {
  return text.replace(ALESYA_MENTION, "").trim();
}
