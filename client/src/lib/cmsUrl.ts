const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

export function isSafeInternalCmsPath(value: unknown): boolean {
  const href = clean(value);
  if (!href.startsWith("/") || href.startsWith("//") || href.startsWith("/\\")) return false;
  return !CONTROL_CHARS.test(href);
}

export function isSafeHttpOrHttpsCmsUrl(value: unknown): boolean {
  const href = clean(value);
  if (!href || CONTROL_CHARS.test(href)) return false;
  try {
    const parsed = new URL(href);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSafeHttpsCmsUrl(value: unknown): boolean {
  const href = clean(value);
  if (!href || CONTROL_CHARS.test(href)) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSafeMailtoCmsUrl(value: unknown): boolean {
  const href = clean(value);
  if (!/^mailto:/i.test(href) || CONTROL_CHARS.test(href)) return false;
  const address = href.slice(href.indexOf(":") + 1).split("?")[0]?.trim() ?? "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
}

export function isSafeTelCmsUrl(value: unknown): boolean {
  const href = clean(value);
  if (!/^tel:/i.test(href) || CONTROL_CHARS.test(href)) return false;
  const number = href.slice(href.indexOf(":") + 1).trim();
  return /^\+?[0-9() .-]{5,32}$/.test(number);
}

export function isSafeCmsActionHref(value: unknown): boolean {
  return (
    isSafeInternalCmsPath(value) ||
    isSafeHttpsCmsUrl(value) ||
    isSafeMailtoCmsUrl(value) ||
    isSafeTelCmsUrl(value)
  );
}

export function normalizeSafeCmsActionHref(value: unknown): string | null {
  const href = clean(value);
  return isSafeCmsActionHref(href) ? href : null;
}

export function isSafeCmsPublicAssetUrl(value: unknown): boolean {
  return isSafeInternalCmsPath(value) || isSafeHttpsCmsUrl(value);
}

export function normalizeSafeCmsPublicAssetUrl(value: unknown): string | null {
  const href = clean(value);
  return isSafeCmsPublicAssetUrl(href) ? href : null;
}

export function validateCmsActionHref(value: unknown): true | string {
  const href = clean(value);
  if (!href) return true;
  return isSafeCmsActionHref(href)
    ? true
    : "Разрешены внутренние пути (/...), HTTPS, mailto: и tel:. Ссылки //host и javascript: запрещены.";
}

export function validateCmsPublicAssetUrl(value: unknown, required = false): true | string {
  const href = clean(value);
  if (!href) return required ? "Укажите путь или HTTPS-ссылку" : true;
  return isSafeCmsPublicAssetUrl(href)
    ? true
    : "Используйте внутренний путь (/...) или полный HTTPS-адрес. Ссылки //host запрещены.";
}

export function validateOptionalHttpHttpsCmsUrl(value: unknown): true | string {
  const href = clean(value);
  if (!href) return true;
  return isSafeHttpOrHttpsCmsUrl(href) ? true : "Используйте полный HTTP/HTTPS-адрес";
}

export function validateOptionalHttpsCmsUrl(value: unknown): true | string {
  const href = clean(value);
  if (!href) return true;
  return isSafeHttpsCmsUrl(href) ? true : "Используйте полный HTTPS-адрес";
}

export function validateCmsRichTextLinks(value: unknown): true | string {
  const visit = (node: unknown): boolean => {
    if (!node || typeof node !== "object") return true;
    const record = node as Record<string, unknown>;
    const type = String(record.type ?? "");
    if (type === "link" || type === "autolink") {
      const fields = record.fields && typeof record.fields === "object"
        ? (record.fields as Record<string, unknown>)
        : undefined;
      const href = fields?.url ?? record.url;
      if (href != null && clean(href) && !isSafeCmsActionHref(href)) return false;
    }
    for (const child of Object.values(record)) {
      if (Array.isArray(child)) {
        if (!child.every(visit)) return false;
      } else if (child && typeof child === "object") {
        if (!visit(child)) return false;
      }
    }
    return true;
  };

  return visit(value)
    ? true
    : "В тексте обнаружена небезопасная ссылка. Разрешены /..., HTTPS, mailto: и tel:.";
}
