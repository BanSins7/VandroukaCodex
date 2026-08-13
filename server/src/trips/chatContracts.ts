export const ALLOWED_CHAT_REACTIONS = [
  "\u{1F44D}",
  "\u2764\uFE0F",
  "\u{1F60A}",
  "\u{1F389}",
  "\u{1F525}",
  "\u{1F44F}",
] as const;

export class ChatContractError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

export type ChatCursor = { createdAt: string; id: string };

function hasUnpairedSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

export function normalizeChatText(raw: string, maxLength = 4_000): string {
  const text = raw.normalize("NFC").trim();
  if (text.length === 0) throw new ChatContractError("CHAT_TEXT_EMPTY", "Message text is empty");
  if (text.length > maxLength) throw new ChatContractError("CHAT_TEXT_TOO_LONG", "Message text is too long");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(text) || hasUnpairedSurrogate(text)) {
    throw new ChatContractError("CHAT_TEXT_INVALID_UNICODE", "Message contains unsupported control or Unicode data");
  }
  return text;
}

export function encodeChatCursor(cursor: ChatCursor): string {
  return Buffer.from(JSON.stringify([cursor.createdAt, cursor.id]), "utf8").toString("base64url");
}

export function decodeChatCursor(raw: string): ChatCursor {
  try {
    const decoded = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (
      !Array.isArray(decoded)
      || decoded.length !== 2
      || typeof decoded[0] !== "string"
      || !Number.isFinite(Date.parse(decoded[0]))
      || typeof decoded[1] !== "string"
      || decoded[1].length === 0
    ) throw new Error("invalid cursor");
    return { createdAt: decoded[0], id: decoded[1] };
  } catch {
    if (Number.isFinite(Date.parse(raw))) return { createdAt: raw, id: "" };
    throw new ChatContractError("CHAT_CURSOR_INVALID", "Invalid chat cursor");
  }
}

export function isAllowedChatReaction(value: string): boolean {
  return (ALLOWED_CHAT_REACTIONS as readonly string[]).includes(value.normalize("NFC"));
}
