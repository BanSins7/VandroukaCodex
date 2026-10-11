-- READ ONLY: inspect where the 179 archived CMS events and the synthetic
-- catalog route points are represented. Run with: psql -X -d vandrouka -f ...
SELECT COUNT(*) AS events_total,
       COUNT(*) FILTER (WHERE source_year=2024) AS source_2024_events
FROM cms.events;

SELECT COUNT(*) AS synthetic_calendar_points,
       COUNT(*) FILTER (WHERE unesco_status='intangible') AS incorrectly_intangible_status,
       COUNT(*) FILTER (WHERE 'unesco-intangible'=ANY(COALESCE(theme_tags,ARRAY[]::text[]))) AS incorrectly_intangible_tag
FROM public.location_catalog
WHERE id LIKE 'event-2024-%'
  AND ('calendar-event'=ANY(COALESCE(theme_tags,ARRAY[]::text[])) OR source_tags @> ARRAY['event','calendar']::text[]);

SELECT COUNT(*) AS actual_intangible_locations
FROM public.location_catalog
WHERE unesco_status='intangible'
  AND id NOT LIKE 'event-2024-%';

SELECT id, name, unesco_status, theme_tags
FROM public.location_catalog
WHERE id LIKE 'event-2024-%'
  AND ('calendar-event'=ANY(COALESCE(theme_tags,ARRAY[]::text[])) OR source_tags @> ARRAY['event','calendar']::text[])
  AND (unesco_status='intangible'
       OR 'unesco-intangible'=ANY(COALESCE(theme_tags,ARRAY[]::text[])))
ORDER BY id LIMIT 20;
