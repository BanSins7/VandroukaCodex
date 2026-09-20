import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const themeTag = z.enum([
  "sightseeing", "unesco-world-heritage", "unesco-tentative", "unesco-intangible",
  "eco-tourism", "religious-tourism", "ethno-tourism", "military-history",
  "gastronomic-tourism", "active-tourism", "agritourism", "event-tourism", "educational-tourism",
  "business-tourism", "industrial-tourism", "hunting-tourism", "national-park", "nature-reserve", "zakaznik", "ramsar", "biosphere",
]);
const protectedTag = z.enum(["national-park", "nature-reserve", "zakaznik", "ramsar", "biosphere"]);

function isObviousPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (isIP(host) === 6) return host === "::" || host === "::1" || /^(fc|fd|fe[89ab]|ff)/.test(host);
  if (isIP(host) !== 4) return false;
  const [a, b] = host.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a! >= 224 ||
    (a === 100 && b! >= 64 && b! <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b! >= 16 && b! <= 31) ||
    (a === 192 && b === 168);
}

function safeExternalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !isObviousPrivateHost(url.hostname);
  } catch {
    return false;
  }
}

const nullableUrl = z.string().trim().max(1000).refine(safeExternalUrl, "Некорректный или небезопасный URL").nullable();

const schema = z.object({
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().min(10).max(5000),
  category: z.enum(["culture", "food", "nature", "entertainment"]),
  city: z.string().trim().max(160).nullable().optional(),
  region: z.string().trim().max(160).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  themeTags: z.array(themeTag).max(20).default([]),
  aliases: z.array(z.string().trim().min(1).max(200)).max(40).default([]),
  unescoStatus: z.enum(["world-heritage", "tentative", "intangible"]).nullable().default(null),
  protectedAreaTags: z.array(protectedTag).max(10).default([]),
  alesyaEnabled: z.boolean().default(true),
  rating: z.number().min(0).max(10).default(0),
  price: z.string().trim().max(120).default(""),
  entryFee: z.number().min(0).max(1_000_000).nullable().optional(),
  duration: z.string().trim().max(120).default(""),
  workingHours: z.string().trim().max(500).nullable().optional(),
  sourceReference: z.string().trim().max(500).default("admin-manual"),
  sourceUrl: nullableUrl.optional(),
  image: z.string().trim().max(1000).default(""),
  lat: z.number().min(51.2, "Широта должна быть в границах Беларуси").max(56.3, "Широта должна быть в границах Беларуси"),
  lng: z.number().min(23.1, "Долгота должна быть в границах Беларуси").max(32.8, "Долгота должна быть в границах Беларуси"),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const body = schema.parse(await req.json());
    const id = `manual-${randomUUID()}`;
    const keyBase = `catalog.manual.${id}`;
    const row = await withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO public.location_catalog (
           id, name_key, name, name_ru, description_key, description, description_ru,
           category, rating, price, duration, image, lat, lng, city, region, address, working_hours, is_active,
           content_status, source_reference, source_url, locale_fallbacks,
           theme_tags, aliases, unesco_status, protected_area_tags, alesya_enabled, taxonomy_verified_at, catalog_version,
           rag_status, moderated_by, moderated_at
         ) VALUES (
           $1, $2, $3, $3, $4, $5, $5,
           $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, false,
           'draft', $17, $18, ARRAY['en','be','zh']::text[],
           $19::text[], $20::text[], $21, $22::text[], $23, now(), 2,
           'pending', $24, now()
         )
         RETURNING *`,
        [
          id,
          `${keyBase}.name`,
          body.name,
          `${keyBase}.description`,
          body.description,
          body.category,
          body.rating,
          body.price,
          body.duration,
          body.image,
          body.lat,
          body.lng,
          body.city ?? null,
          body.region ?? null,
          body.address ?? null,
          body.workingHours ?? null,
          body.sourceReference || "admin-manual",
          body.sourceUrl ?? null,
          body.themeTags,
          body.aliases,
          body.unescoStatus,
          body.protectedAreaTags,
          body.alesyaEnabled,
          admin.email,
        ],
      );
      let created = result.rows[0];
      if (body.entryFee !== undefined) {
        const updated = await client.query(
          `UPDATE public.location_catalog
           SET entry_fee=$1
           WHERE id=$2
           RETURNING *`,
          [body.entryFee ?? null, id],
        );
        created = updated.rows[0];
      }
      await writeAdminAudit(client, admin, "catalog.create", "location_catalog", id, null, created);
      return created;
    });
    return Response.json({ ok: true, row, rag: "skipped" }, { status: 201 });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
