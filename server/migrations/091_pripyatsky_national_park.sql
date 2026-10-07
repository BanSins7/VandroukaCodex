-- BELTRIP: Pripyatsky National Park canonical catalog row.
-- Coordinates are the supplied administrative-office point in Lyaskovichi.
-- The image is a project-supplied static asset, not an external hotlink.

INSERT INTO public.location_catalog (
  id,name_key,name,description_key,description,category,price,duration,image,lat,lng,is_active,
  city,region,source_category,content_status,source_url,source_reference,description_ru,address,
  source_tags,theme_tags,protected_area_tags,alesya_enabled
) VALUES (
  'pripyatsky-national-park',
  'catalog.pripyatsky-national-park.name',
  'Национальный парк «Припятский»',
  'catalog.pripyatsky-national-park.description',
  'Уникальный природный и историко-культурный регион на юге Беларуси в долине среднего течения Припяти. Здесь сохранились крупные болотные и пойменные природные комплексы, дубравы и богатый животный и растительный мир.',
  'nature','', '', '/catalog-static/pripyatsky-national-park.jpg',
  52.116184,28.159166,true,
  'Лясковичи','Гомельская область','Национальный парк','published',
  'https://www.npp.by/about_national_park/locatoin/',
  'https://ru.belarus.travel/landmarks/natcionalnyi-park-pripiatskii',
  'Уникальный природный и историко-культурный регион на юге Беларуси в долине среднего течения Припяти. Здесь сохранились крупные болотные и пойменные природные комплексы, дубравы и богатый животный и растительный мир.',
  'Гомельская область, Петриковский район, агрогородок Лясковичи',
  ARRAY['national-park','protected-area','nature','pripyat']::text[],
  ARRAY['nature','national-park','protected-area','sightseeing']::text[],
  ARRAY['national-park','protected-area']::text[],true
)
ON CONFLICT (id) DO UPDATE SET
  name=EXCLUDED.name, description=EXCLUDED.description, category='nature', image=EXCLUDED.image,
  lat=EXCLUDED.lat, lng=EXCLUDED.lng, is_active=true, city=EXCLUDED.city, region=EXCLUDED.region,
  source_category=EXCLUDED.source_category, content_status='published', source_url=EXCLUDED.source_url,
  source_reference=EXCLUDED.source_reference, description_ru=EXCLUDED.description_ru, address=EXCLUDED.address,
  source_tags=EXCLUDED.source_tags, theme_tags=EXCLUDED.theme_tags, protected_area_tags=EXCLUDED.protected_area_tags, alesya_enabled=true;
