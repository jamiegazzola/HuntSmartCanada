// Alberta big game species distribution: Mapbox GL JS v3 (^3.0.3) sources, layers and popup payload.
// Data: scripts/build_alberta_layers.py -> scripts/generate_ab_tiles.sh (source-layers "ab_distribution", "ab_wmus").
// The score is ABMI's modelled relative abundance scaled 1-100 within each species. It is not a population count or a
// density estimate, and it must not be compared across species. Blank areas have no model value, which is not "no animals".
import type {
  Map as MapboxMap,
  MapboxGeoJSONFeature,
  FillLayerSpecification,
  LineLayerSpecification,
  SymbolLayerSpecification,
  VectorSourceSpecification,
  ExpressionSpecification,
} from 'mapbox-gl';

export type AlbertaSpecies = 'moose' | 'mule_deer' | 'white_tailed_deer' | 'elk' | 'pronghorn' | 'black_bear' | 'cougar';
export type DensityTier = 'Low' | 'Moderate' | 'High' | 'Very High' | 'Core Hotspot';

export const AB_SPECIES_LABELS: Record<AlbertaSpecies, string> = {
  moose: 'Moose', mule_deer: 'Mule Deer', white_tailed_deer: 'White-tailed Deer', elk: 'Elk',
  pronghorn: 'Pronghorn', black_bear: 'Black Bear', cougar: 'Cougar',
};
export const AB_TIERS: readonly DensityTier[] = ['Low', 'Moderate', 'High', 'Very High', 'Core Hotspot'];

export const AB_SOURCE_IDS = { distribution: 'ab-distribution', wmus: 'ab-wmus' } as const;
export const AB_SOURCE_LAYERS = { distribution: 'ab_distribution', wmus: 'ab_wmus' } as const;
export const AB_LAYER_IDS = {
  fill: 'ab-distribution-fill',
  wmuLine: 'ab-wmu-line',
  wmuLabel: 'ab-wmu-label',
} as const;

/** Zoom where the map switches from overview (density fill) to detail (terrain shows through, WMU lines and codes). */
export const AB_DETAIL_ZOOM = 7.5;

/** Shared 5-step ramp over suitability_score: transparent at 0, then #FEF0D9 -> #B30000. */
export const AB_SUITABILITY_COLOR: ExpressionSpecification = [
  'interpolate', ['linear'], ['coalesce', ['get', 'suitability_score'], 0],
  0, 'rgba(254, 240, 217, 0)',
  20, '#FEF0D9',
  40, '#FDCC8A',
  60, '#FC8D59',
  80, '#E34A33',
  100, '#B30000',
];
/** Legend stops (one swatch per tier, at the tier's upper bound). */
export const AB_LEGEND: ReadonlyArray<{ tier: DensityTier; range: string; color: string }> = [
  { tier: 'Low', range: '1–20', color: '#FEF0D9' },
  { tier: 'Moderate', range: '21–40', color: '#FDCC8A' },
  { tier: 'High', range: '41–60', color: '#FC8D59' },
  { tier: 'Very High', range: '61–80', color: '#E34A33' },
  { tier: 'Core Hotspot', range: '81–100', color: '#B30000' },
];

/** A tileset: 'mapbox://account.tileset' or a TileJSON URL (zoom range read from it), or a {z}/{x}/{y} template with its range. */
export type AlbertaTileSource = string | { tiles: string; minzoom: number; maxzoom: number };
export interface AlbertaTileUrls {
  distribution: AlbertaTileSource;
  wmus: AlbertaTileSource;
}
/** Zoom ranges scripts/generate_ab_tiles.sh produces (it prints them). The WMU tileset uses -zg, which chose 0-7 for the
 *  official boundaries; Mapbox over-zooms past maxzoom only if the source declares it, so pass the real range for templates. */
export const AB_TILE_ZOOMS = { distribution: { minzoom: 4, maxzoom: 12 }, wmus: { minzoom: 0, maxzoom: 7 } } as const;

export function albertaSources(urls: AlbertaTileUrls): Record<string, VectorSourceSpecification> {
  const src = (s: AlbertaTileSource, z: { minzoom: number; maxzoom: number }): VectorSourceSpecification =>
    typeof s !== 'string' ? { type: 'vector', tiles: [s.tiles], minzoom: s.minzoom, maxzoom: s.maxzoom }
      : s.startsWith('mapbox://') || /\.json(\?|$)/.test(s) ? { type: 'vector', url: s }
        : { type: 'vector', tiles: [s], minzoom: z.minzoom, maxzoom: z.maxzoom };
  return {
    [AB_SOURCE_IDS.distribution]: src(urls.distribution, AB_TILE_ZOOMS.distribution),
    [AB_SOURCE_IDS.wmus]: src(urls.wmus, AB_TILE_ZOOMS.wmus),
  };
}

const speciesFilter = (species: AlbertaSpecies): ExpressionSpecification => ['==', ['get', 'species'], species];

export function albertaLayers(species: AlbertaSpecies): [FillLayerSpecification, LineLayerSpecification, SymbolLayerSpecification] {
  const fill: FillLayerSpecification = {
    id: AB_LAYER_IDS.fill,
    type: 'fill',
    source: AB_SOURCE_IDS.distribution,
    'source-layer': AB_SOURCE_LAYERS.distribution,
    minzoom: 4,
    filter: speciesFilter(species),
    paint: {
      'fill-color': AB_SUITABILITY_COLOR,
      // 4-7.5 smooth density fill; from 7.5 fade to 0.45 so terrain / topo relief shows through
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.65, AB_DETAIL_ZOOM, 0.65, AB_DETAIL_ZOOM + 0.75, 0.45],
      'fill-antialias': false, // no hairline seams between adjacent tiers
    },
  };
  const wmuLine: LineLayerSpecification = {
    id: AB_LAYER_IDS.wmuLine,
    type: 'line',
    source: AB_SOURCE_IDS.wmus,
    'source-layer': AB_SOURCE_LAYERS.wmus,
    filter: ['==', ['get', 'feature_type'], 'boundary'],
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': '#1f2a24',
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.25, AB_DETAIL_ZOOM, 0.25, AB_DETAIL_ZOOM + 0.75, 0.85],
      'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.4, AB_DETAIL_ZOOM, 0.6, 10, 1.4, 12, 2],
    },
  };
  const wmuLabel: SymbolLayerSpecification = {
    id: AB_LAYER_IDS.wmuLabel,
    type: 'symbol',
    source: AB_SOURCE_IDS.wmus,
    'source-layer': AB_SOURCE_LAYERS.wmus,
    minzoom: AB_DETAIL_ZOOM, // hidden below 7.5
    filter: ['==', ['get', 'feature_type'], 'label'],
    layout: {
      // WMUNIT_CODE is zero-padded ("00539"); show "539"
      'text-field': ['to-string', ['to-number', ['get', 'WMUNIT_CODE']]],
      'text-size': ['interpolate', ['linear'], ['zoom'], AB_DETAIL_ZOOM, 11, 11, 14],
      'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
      'text-allow-overlap': false,
    },
    paint: {
      'text-color': '#13201a',
      'text-halo-color': 'rgba(255, 255, 255, 0.9)',
      'text-halo-width': 1.4,
      'text-opacity': ['interpolate', ['linear'], ['zoom'], AB_DETAIL_ZOOM, 0, AB_DETAIL_ZOOM + 0.4, 1],
    },
  };
  return [fill, wmuLine, wmuLabel];
}

/** Adds (or re-targets) the Alberta layers. Call after 'style.load'; switching species is a filter change, not a reload. */
export function addAlbertaSpeciesLayers(map: MapboxMap, urls: AlbertaTileUrls, species: AlbertaSpecies, beforeId?: string): void {
  for (const [id, spec] of Object.entries(albertaSources(urls))) if (!map.getSource(id)) map.addSource(id, spec);
  for (const layer of albertaLayers(species)) {
    if (map.getLayer(layer.id)) {
      if (layer.id === AB_LAYER_IDS.fill) map.setFilter(layer.id, speciesFilter(species));
    } else map.addLayer(layer, beforeId);
  }
}

export function setAlbertaSpecies(map: MapboxMap, species: AlbertaSpecies): void {
  if (map.getLayer(AB_LAYER_IDS.fill)) map.setFilter(AB_LAYER_IDS.fill, speciesFilter(species));
}

export function removeAlbertaSpeciesLayers(map: MapboxMap): void {
  for (const id of [AB_LAYER_IDS.wmuLabel, AB_LAYER_IDS.wmuLine, AB_LAYER_IDS.fill]) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of Object.values(AB_SOURCE_IDS)) if (map.getSource(id)) map.removeSource(id);
}

export interface AlbertaPopupPayload {
  unit_id: string | null;
  species: AlbertaSpecies;
  species_label: string;
  density_tier: DensityTier;
  suitability_score: number;
  /** One line to show under the numbers so the score is not read as an animal count. */
  note: string;
}

const tierFromScore = (s: number): DensityTier => AB_TIERS[Math.min(4, Math.max(0, Math.ceil(s / 20) - 1))];

/** Clean hover / click payload for a rendered ab-distribution-fill feature (null for anything else). */
export function albertaPopupPayload(feature: MapboxGeoJSONFeature | undefined | null): AlbertaPopupPayload | null {
  if (!feature || feature.layer?.id !== AB_LAYER_IDS.fill) return null;
  // mapbox-gl 3.x types properties via the GeoJSON Feature it wraps; read them structurally so 3.0-3.x all compile
  const p: Record<string, unknown> = (feature as unknown as { properties?: Record<string, unknown> | null }).properties ?? {};
  const score = Math.round(Number(p.suitability_score));
  const species = String(p.species) as AlbertaSpecies;
  if (!Number.isFinite(score) || !(species in AB_SPECIES_LABELS)) return null;
  const tier = (AB_TIERS as readonly string[]).includes(String(p.density_tier)) ? (String(p.density_tier) as DensityTier) : tierFromScore(score);
  return {
    unit_id: p.unit_id ? String(p.unit_id) : null,
    species,
    species_label: AB_SPECIES_LABELS[species],
    density_tier: tier,
    suitability_score: score,
    note: 'ABMI habitat model, relative within this species. Not an animal count.',
  };
}

/** Wires hover cursor + click payload; returns an unsubscribe function. */
export function bindAlbertaPopup(map: MapboxMap, onFeature: (payload: AlbertaPopupPayload | null, lngLat: [number, number]) => void): () => void {
  const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
  const leave = () => { map.getCanvas().style.cursor = ''; onFeature(null, [0, 0]); };
  const pick = (e: { features?: MapboxGeoJSONFeature[]; lngLat: { lng: number; lat: number } }) =>
    onFeature(albertaPopupPayload(e.features?.[0]), [e.lngLat.lng, e.lngLat.lat]);
  map.on('mouseenter', AB_LAYER_IDS.fill, enter);
  map.on('mouseleave', AB_LAYER_IDS.fill, leave);
  map.on('mousemove', AB_LAYER_IDS.fill, pick);
  map.on('click', AB_LAYER_IDS.fill, pick);
  return () => {
    map.off('mouseenter', AB_LAYER_IDS.fill, enter);
    map.off('mouseleave', AB_LAYER_IDS.fill, leave);
    map.off('mousemove', AB_LAYER_IDS.fill, pick);
    map.off('click', AB_LAYER_IDS.fill, pick);
  };
}
