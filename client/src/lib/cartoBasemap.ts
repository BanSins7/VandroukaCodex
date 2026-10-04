// CARTO raster basemaps require an API key in the browser tile request.
// This key is intentionally used only for the public basemap tile service.
const CARTO_BASEMAP_API_KEY = "cb1_48wz_1_08ad2d61f487b0e4998d3df2";

export const CARTO_VOYAGER_TILE_URL =
  `https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${CARTO_BASEMAP_API_KEY}`;

export const CARTO_OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
