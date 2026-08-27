import { isAllowedPhotoLicense } from "./contracts.js";

export type VerifiedWikimediaPhoto = {
  imageUrl: string;
  sourcePageUrl: string;
  width: number;
  height: number;
  attribution: string;
  licenseCode: string;
  licenseUrl: string | null;
};

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeLicense(raw: string): string {
  const value = raw.trim().toLowerCase().replace(/[ _]+/g, "-");
  const aliases: Array<[RegExp, string]> = [
    [/^cc-by-sa-4(?:\.0)?$/, "cc-by-sa-4.0"],
    [/^cc-by-sa-3(?:\.0)?$/, "cc-by-sa-3.0"],
    [/^cc-by-sa-2(?:\.0)?$/, "cc-by-sa-2.0"],
    [/^cc-by-4(?:\.0)?$/, "cc-by-4.0"],
    [/^cc-by-3(?:\.0)?$/, "cc-by-3.0"],
    [/^cc-by-2(?:\.0)?$/, "cc-by-2.0"],
    [/^cc0(?:-1\.0)?$/, "cc0-1.0"],
    [/^public-domain$/, "public-domain"],
  ];
  for (const [pattern, normalized] of aliases) if (pattern.test(value)) return normalized;
  return value;
}

export async function loadVerifiedWikimediaPhoto(fileName: string): Promise<VerifiedWikimediaPhoto> {
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.searchParams.set("action", "query");
  api.searchParams.set("format", "json");
  api.searchParams.set("prop", "imageinfo");
  api.searchParams.set("iiprop", "url|size|extmetadata");
  api.searchParams.set("titles", `File:${fileName}`);
  api.searchParams.set("origin", "*");

  const response = await fetch(api, {
    headers: { "user-agent": "VandroukaContentFix/9.0" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Wikimedia API HTTP ${response.status} for ${fileName}`);
  const payload = await response.json() as {
    query?: {
      pages?: Record<string, {
        missing?: string;
        imageinfo?: Array<{
          url?: string;
          descriptionurl?: string;
          width?: number;
          height?: number;
          extmetadata?: Record<string, { value?: string }>;
        }>;
      }>;
    };
  };
  const page = Object.values(payload.query?.pages ?? {})[0];
  const info = page?.imageinfo?.[0];
  if (!page || page.missing != null || !info?.url || !info.descriptionurl || !info.width || !info.height) {
    throw new Error(`Wikimedia file not found or incomplete: ${fileName}`);
  }
  if (info.width < 1200 || info.height < 675) {
    throw new Error(`Wikimedia photo too small (${info.width}x${info.height}): ${fileName}`);
  }
  const meta = info.extmetadata ?? {};
  const rawLicense = meta.LicenseShortName?.value ?? "";
  const licenseCode = normalizeLicense(rawLicense);
  if (!isAllowedPhotoLicense(licenseCode)) {
    throw new Error(`Wikimedia license is not publishable (${rawLicense}): ${fileName}`);
  }
  const author = stripHtml(meta.Artist?.value ?? meta.Credit?.value ?? "Wikimedia Commons contributor");
  const licenseUrl = meta.LicenseUrl?.value?.trim() || null;
  return {
    imageUrl: info.url,
    sourcePageUrl: info.descriptionurl,
    width: info.width,
    height: info.height,
    attribution: `${author} / Wikimedia Commons`,
    licenseCode,
    licenseUrl,
  };
}
