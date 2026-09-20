import "server-only";

const ALLOWED_LICENSES = [
  "cc0",
  "cc0-1.0",
  "cc-by-2.0",
  "cc-by-3.0",
  "cc-by-4.0",
  "cc-by-sa-2.0",
  "cc-by-sa-3.0",
  "cc-by-sa-4.0",
  "public-domain",
  "pexels-license",
  "proprietary-approved",
] as const;

const SQL_LICENSES = ALLOWED_LICENSES.map((value) => `'${value}'`).join(",");

export function publishableCatalogPhotoPredicate(photoAlias: string, catalogAlias = "l"): string {
  return `(${photoAlias}.catalog_id=${catalogAlias}.id
    AND ${photoAlias}.is_approved = true
    AND ${photoAlias}.attribution IS NOT NULL AND btrim(${photoAlias}.attribution) <> ''
    AND lower(regexp_replace(btrim(${photoAlias}.license_code), '[ _]+', '-', 'g')) = ANY(ARRAY[${SQL_LICENSES}]::text[])
    AND ${photoAlias}.source_page_url IS NOT NULL AND btrim(${photoAlias}.source_page_url) <> ''
    AND ${photoAlias}.verified_at IS NOT NULL)`;
}

export function hasPublishableCatalogPhotoSql(catalogAlias = "l", photoAlias = "p"): string {
  return `EXISTS (SELECT 1 FROM public.location_catalog_photos ${photoAlias} WHERE ${publishableCatalogPhotoPredicate(photoAlias, catalogAlias)})`;
}
