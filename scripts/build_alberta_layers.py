#!/usr/bin/env python3
"""Alberta big game species distribution layers (ETL) for the HuntSmart Hunt Map.

Inputs
  * Official Wildlife Management Unit polygons, Government of Alberta ArcGIS service
    (boundary/fish_and_wildlife_administrative_area/MapServer/31, "Wildlife Management Unit Outline", 198 units,
    field WMUNIT_CODE). Cached in data/raw/alberta/wmu-source.geojson; --offline reuses the cache.
  * ABMI species-habitat model rasters (1 km, relative abundance) dropped in data/raw/abmi/<slug>.tif
    (see data/raw/abmi/README.md). Missing species are skipped, never invented.

Method (accuracy first; private and agricultural land is NOT masked)
  1. Valid cells: finite, not NoData, > 0. Cells with no prediction stay empty (blank != absent).
  2. relative_suitability 1-100: clip each species' valid values to its own 1st-99th percentile and scale linearly
     (keeps the model's relative differences; one extreme cell cannot flatten the rest). --method rank uses percentile
     rank instead (equal-area tiers). Scores are within-species: never compare a moose score with an elk score.
  3. Five tiers (1-20, 21-40, 41-60, 61-80, 81-100). Adjacent cells of one tier are merged (4-connectivity) and
     vectorised in the raster's own projection; the polygons, not the raster, are reprojected to EPSG:4326, so cell
     values are never resampled. Stair-step edges are smoothed with a coverage-preserving simplification (no gaps or
     overlaps between tiers); the area check below fails the build if tier areas move by more than 2%.
  4. Split by the true WMU boundaries; each piece's suitability_score is the mean of the cells whose centres fall in
     it (pieces smaller than a cell take their merged region's mean).

Outputs (data/processed/alberta/)
  ab_wmus.geojson                 WMU boundaries (feature_type "boundary") + label points (feature_type "label")
  ab_species_distribution.geojson province, unit_id, species, suitability_score, density_tier, tier
  ab_species_manifest.json        per species: source file SHA-256, CRS, resolution, p1/p99, cells and area per tier

Run:  .venv-geo/bin/python -I scripts/build_alberta_layers.py [--offline] [--species moose,elk] [--method linear|rank]
"""
import argparse, datetime, hashlib, json, math, sys
from pathlib import Path

import numpy as np
import geopandas as gpd
import pandas as pd
import rasterio
import rasterio.features
import shapely
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
WMU_SERVICE = 'https://geospatial.alberta.ca/titan/rest/services/boundary/fish_and_wildlife_administrative_area/MapServer/31'
SPECIES = ['moose', 'mule_deer', 'white_tailed_deer', 'elk', 'pronghorn', 'black_bear', 'cougar']
TIERS = {1: 'Low', 2: 'Moderate', 3: 'High', 4: 'Very High', 5: 'Core Hotspot'}
WORK_CRS = 'EPSG:3400'          # NAD83 / Alberta 10-TM (Forest): metres, used for WMU geometry work
SIMPLIFY_M = 1000               # GEOS coverage simplify (Visvalingam): ~one 1 km cell removes the stair-step corners;
                                # tier areas are checked below (fail above 2% drift)
WMU_SIMPLIFY_M = 75              # WMU outlines: ~75 m, far below the 1 km habitat cells


def log(*a):
    print(*a, flush=True)


def rel(p: Path):
    return p.relative_to(ROOT) if p.is_relative_to(ROOT) else p


# ---------------------------------------------------------------- WMUs
def fetch_wmus(cache: Path, offline: bool) -> gpd.GeoDataFrame:
    if offline:
        if not cache.exists():
            sys.exit(f'--offline but no WMU cache at {cache}')
        log('WMUs: using cache', rel(cache))
    else:
        import requests
        s = requests.Session(); s.headers['User-Agent'] = 'HuntSmart-ETL/1.0'
        count = s.get(WMU_SERVICE + '/query', params={'where': '1=1', 'returnCountOnly': 'true', 'f': 'json'}, timeout=60).json()['count']
        feats, offset = [], 0
        while offset < count:
            r = s.get(WMU_SERVICE + '/query', params={'where': '1=1', 'outFields': 'WMUNIT_CODE,WMUNIT_NAME', 'outSR': 4326, 'f': 'geojson',
                                                     'resultOffset': offset, 'resultRecordCount': 1000, 'orderByFields': 'OBJECTID'}, timeout=120)
            r.raise_for_status(); page = r.json()['features']
            if not page: break
            feats += page; offset += len(page)
        if len(feats) != count:
            sys.exit(f'WMU service returned {len(feats)} of {count} features')
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps({'type': 'FeatureCollection', 'source': WMU_SERVICE, 'fetched': datetime.date.today().isoformat(), 'features': feats}))
        log(f'WMUs: fetched {count} from the Government of Alberta service')
    g = gpd.read_file(cache)
    if g.crs is None:
        g = g.set_crs(4326)
    g['geometry'] = shapely.make_valid(g.geometry.values)
    g = g[g['WMUNIT_CODE'].notna()].copy()
    g['WMUNIT_CODE'] = g['WMUNIT_CODE'].astype(str).str.strip()
    g['unit_id'] = 'AB-' + g['WMUNIT_CODE'].map(lambda c: str(int(c)) if c.isdigit() else c)
    # one row per unit (a unit split into several records is dissolved, never dropped)
    g = g.dissolve(by=['WMUNIT_CODE', 'unit_id'], aggfunc={'WMUNIT_NAME': 'first'}).reset_index()
    log(f'WMUs: {len(g)} units')
    # lightweight but topologically clean: shared borders simplified once, so neighbours still meet exactly.
    # The same outlines are used to split the habitat, so habitat pieces and WMU lines match on the map.
    g = g.to_crs(WORK_CRS)
    g['geometry'] = shapely.coverage_simplify(g.geometry.values, WMU_SIMPLIFY_M)
    return g


def write_wmus(wmus: gpd.GeoDataFrame, out: Path):
    w = wmus
    b = w[['WMUNIT_CODE', 'unit_id', 'WMUNIT_NAME', 'geometry']].rename(columns={'WMUNIT_NAME': 'name'}).assign(feature_type='boundary')
    lbl = b.copy(); lbl['geometry'] = shapely.point_on_surface(w.geometry.values); lbl['feature_type'] = 'label'
    allf = gpd.GeoDataFrame(pd.concat([b, lbl], ignore_index=True), crs=WORK_CRS).to_crs(4326)
    allf.to_file(out, driver='GeoJSON', layer_options={'COORDINATE_PRECISION': 5, 'RFC7946': 'YES'})
    log(f'wrote {rel(out)} ({out.stat().st_size // 1024} KB)')


# ---------------------------------------------------------------- species rasters
def scores_for(values: np.ndarray, method: str):
    if method == 'rank':
        from scipy.stats import rankdata
        s = np.ceil(rankdata(values, method='average') / values.size * 100)
        return np.clip(s, 1, 100).astype(np.int16), None, None
    p1, p99 = np.percentile(values, [1, 99])
    if p99 <= p1:
        return np.full(values.shape, 50, np.int16), float(p1), float(p99)
    s = 1 + np.round(99 * (np.clip(values, p1, p99) - p1) / (p99 - p1))
    return s.astype(np.int16), float(p1), float(p99)


def build_species(slug: str, tif: Path, wmus: gpd.GeoDataFrame, method: str):
    with rasterio.open(tif) as src:
        if src.crs is None:
            sys.exit(f'{tif.name}: raster has no CRS; cannot place it safely')
        band = src.read(1, masked=True).astype('float64')
        transform, crs, res = src.transform, src.crs, src.res
    data = band.filled(np.nan)
    valid = np.isfinite(data) & (data > 0)
    n = int(valid.sum())
    if n == 0:
        log(f'{slug}: no valid cells, skipped'); return None, None
    score = np.zeros(data.shape, np.int16)
    score[valid], p1, p99 = scores_for(data[valid], method)
    tier = np.where(valid, np.ceil(score / 20).astype(np.int16), 0)
    tier[valid & (tier == 0)] = 1

    # merge adjacent equal-tier cells (4-connectivity, same as rasterio's polygoniser)
    comp = np.zeros(data.shape, np.int32); nxt = 0
    for t in range(1, 6):
        lab, k = ndimage.label(tier == t)
        comp[lab > 0] = lab[lab > 0] + nxt; nxt += k
    ids = np.arange(1, nxt + 1)
    comp_mean = dict(zip(ids, ndimage.mean(score, labels=comp, index=ids)))
    comp_tier = dict(zip(ids, ndimage.maximum(tier, labels=comp, index=ids).astype(int)))
    geoms, cid = [], []
    for geom, v in rasterio.features.shapes(comp, mask=comp > 0, transform=transform, connectivity=4):
        geoms.append(shapely.geometry.shape(geom)); cid.append(int(v))
    hab = gpd.GeoDataFrame({'cid': cid}, geometry=geoms, crs=crs).dissolve(by='cid').reset_index()
    hab['tier'] = hab['cid'].map(comp_tier)
    raw_area = hab.groupby('tier').geometry.apply(lambda s: s.area.sum()).to_dict()

    # smooth stair steps without opening gaps between tiers, then check nothing material moved
    hab['geometry'] = shapely.make_valid(shapely.coverage_simplify(hab.geometry.values, SIMPLIFY_M * (1 if crs.is_projected else 1e-5)))
    new_area = hab.groupby('tier').geometry.apply(lambda s: s.area.sum()).to_dict()
    for t, a in raw_area.items():
        d = abs(new_area.get(t, 0) - a) / a
        if d > 0.02:
            sys.exit(f'{slug}: simplification changed tier {t} area by {d:.1%}; lower SIMPLIFY_M')

    # split by the true WMU boundaries (identity keeps any habitat outside every WMU, with unit_id null)
    w = wmus.to_crs(crs)[['unit_id', 'geometry']]
    pieces = gpd.overlay(hab, w, how='identity', keep_geom_type=True)
    pieces = pieces[~pieces.geometry.is_empty & (pieces.geometry.area > 0)].reset_index(drop=True)
    # score of each piece: mean of the cells whose centres are in it
    pid = rasterio.features.rasterize(((g, i + 1) for i, g in enumerate(pieces.geometry)), out_shape=data.shape, transform=transform, fill=0, dtype='int32')
    pidx = np.arange(1, len(pieces) + 1)
    sums = ndimage.sum(score * valid, labels=pid, index=pidx); cnts = ndimage.sum(valid, labels=pid, index=pidx)
    own = np.where(cnts > 0, sums / np.maximum(cnts, 1), np.nan)
    fallback = pieces['cid'].map(comp_mean).to_numpy()
    sc = np.where(np.isnan(own), fallback, own)
    pieces['suitability_score'] = np.clip(np.round(sc), 1, 100).astype(int)
    # tier stays the merged region's tier (a piece is made only of that tier's cells; its mean can't leave the band)
    pieces['density_tier'] = pieces['tier'].map(TIERS)
    pieces['province'] = 'AB'; pieces['species'] = slug
    out = pieces[['province', 'unit_id', 'species', 'suitability_score', 'density_tier', 'tier', 'geometry']].to_crs(4326)

    cell_km2 = abs(res[0] * res[1]) / 1e6 if crs.is_projected else None
    meta = {'file': tif.name, 'sha256': hashlib.sha256(tif.read_bytes()).hexdigest(), 'crs': crs.to_string(), 'resolution': list(res),
            'validCells': n, 'method': method, 'p1': p1, 'p99': p99,
            'cellsPerTier': {TIERS[t]: int((tier == t).sum()) for t in range(1, 6)},
            'areaKm2PerTier': {TIERS[t]: round(float(new_area.get(t, 0)) / 1e6, 1) for t in range(1, 6)} if crs.is_projected else None,
            'cellKm2': cell_km2, 'features': len(out), 'outsideAnyWmu': int(out['unit_id'].isna().sum())}
    log(f"{slug:18} {n:8} cells  {len(out):6} features  tiers {meta['cellsPerTier']}")
    return out, meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', default=str(ROOT / 'data/raw/abmi'))
    ap.add_argument('--out', default=str(ROOT / 'data/processed/alberta'))
    ap.add_argument('--wmu-cache', default=str(ROOT / 'data/raw/alberta/wmu-source.geojson'))
    ap.add_argument('--offline', action='store_true')
    ap.add_argument('--species', default=','.join(SPECIES))
    ap.add_argument('--method', choices=['linear', 'rank'], default='linear')
    a = ap.parse_args()
    raw, out = Path(a.raw), Path(a.out); out.mkdir(parents=True, exist_ok=True)
    wmus = fetch_wmus(Path(a.wmu_cache), a.offline)
    write_wmus(wmus, out / 'ab_wmus.geojson')
    parts, manifest = [], {'generated': datetime.datetime.now().isoformat(timespec='seconds'), 'wmuSource': WMU_SERVICE,
                           'metric': 'ABMI modelled relative abundance, scaled 1-100 within each species. Not a population count or density estimate.',
                           'species': {}, 'missing': []}
    for slug in [s.strip() for s in a.species.split(',') if s.strip()]:
        if slug not in SPECIES:
            sys.exit(f'unknown species {slug}; expected one of {SPECIES}')
        tif = next((p for p in (raw / f'{slug}.tif', raw / f'{slug}.tiff') if p.exists()), None)
        if not tif:
            manifest['missing'].append(slug); log(f'{slug:18} no raster in {raw} (skipped)'); continue
        g, meta = build_species(slug, tif, wmus, a.method)
        if g is not None:
            parts.append(g); manifest['species'][slug] = meta
    dist = out / 'ab_species_distribution.geojson'
    if parts:
        gpd.GeoDataFrame(pd.concat(parts, ignore_index=True), crs=4326).to_file(dist, driver='GeoJSON', layer_options={'COORDINATE_PRECISION': 5, 'RFC7946': 'YES'})
        log(f'wrote {rel(dist)} ({dist.stat().st_size // 1024} KB)')
    else:
        log('no species rasters found: ab_species_distribution.geojson not written (see data/raw/abmi/README.md)')
    (out / 'ab_species_manifest.json').write_text(json.dumps(manifest, indent=1))


if __name__ == '__main__':
    main()
