-- Localized calendar entries from the 2024 archive are events, not UNESCO
-- Intangible Cultural Heritage sites. Correct only synthetic route-point rows
-- imported under the event-2024-* namespace. Never touch the actual UNESCO
-- places (Semezhevo, Budslav, Pogost, Neglyubka, etc.), or the 179 CMS events.
-- Append-only/idempotent migration, executed in a transaction by the runner.
UPDATE public.location_catalog AS place
   SET theme_tags = array_remove(COALESCE(place.theme_tags, ARRAY[]::text[]), 'unesco-intangible'),
       unesco_status = CASE WHEN place.unesco_status = 'intangible' THEN NULL ELSE place.unesco_status END
 WHERE place.id LIKE 'event-2024-%'
   AND (
     'calendar-event' = ANY(COALESCE(place.theme_tags, ARRAY[]::text[]))
     OR (place.source_tags @> ARRAY['event','calendar']::text[])
   )
   AND (place.unesco_status = 'intangible'
        OR 'unesco-intangible' = ANY(COALESCE(place.theme_tags, ARRAY[]::text[])));
