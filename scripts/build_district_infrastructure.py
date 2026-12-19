#!/usr/bin/env python3
"""District infrastructure indicators from the processed OSM layers (run on the laptop that holds data/processed/osm/).
Output: data/processed/infrastructure/district_infrastructure_indicators.csv  (one row per engine map unit)
Notes: features are assigned to a district by their representative point (midpoint for roads), so lengths are approximate near borders.
Hospital access = straight-line distance from the midpoint of each major-road segment to the nearest mapped hospital of ANY kind (OSM tags
about emergency/trauma care are too sparse to use), measured in EPSG:32644 metres. It is not travel time and not trauma capability."""
import sys, argparse, pathlib, numpy as np, pandas as pd, geopandas as gpd, shapely
ROOT = pathlib.Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser(); ap.add_argument("--osm", default=str(ROOT/"data/processed/osm")); ap.add_argument("--geo", default=str(ROOT/"data/geospatial"))
ap.add_argument("--out", default=str(ROOT/"data/processed/infrastructure")); a = ap.parse_args()
OSM, OUT = pathlib.Path(a.osm), pathlib.Path(a.out); OUT.mkdir(parents=True, exist_ok=True)
UNIT = lambda d: "Nagapattinam (incl. Mayiladuthurai)" if d == "Nagapattinam" else d       # same unit names as the accident table
MAJOR = ["motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link"]
q = lambda L: "highway IN (" + ",".join(f"'{x}'" for x in L) + ")"
D = gpd.read_file(pathlib.Path(a.geo)/"tn_districts.geojson")[["district", "geometry"]]
D["district"] = D.district.map(UNIT); D["area_km2"] = D.to_crs(32644).area / 1e6
out = D[["district", "area_km2"]].set_index("district")
def read(name, **kw):
    f = OSM/f"tn_{name}.geojson"; return gpd.read_file(f, engine="pyogrio", **kw) if f.exists() else None
roads = read("roads", where=q(MAJOR + ["secondary", "secondary_link"]), columns=["highway", "district", "in_tn"])
roads = roads[roads.in_tn.astype(bool)].copy(); roads["district"] = roads.district.map(UNIT)
roads["km"] = roads.to_crs(32644).length / 1000; roads["major"] = roads.highway.isin(MAJOR)
out["major_road_km"] = roads[roads.major].groupby("district").km.sum(); out["secondary_road_km"] = roads[~roads.major].groupby("district").km.sum()
out["major_road_km_per_100km2"] = out.major_road_km / out.area_km2 * 100
H = read("hospitals", columns=["emergency", "district", "in_tn"])
Hin = H[H.in_tn.astype(bool)].copy(); Hin["district"] = Hin.district.map(UNIT)
out["hospitals_mapped"] = Hin.groupby("district").size(); out["hospitals_emergency_tagged"] = Hin[Hin.emergency.notna()].groupby("district").size()
# distance from each major-road segment midpoint to the nearest hospital (hospitals just outside the border count too)
hp = H.to_crs(32644).geometry.representative_point().values
mid = roads[roads.major].to_crs(32644); mp = shapely.line_interpolate_point(mid.geometry.values, 0.5, normalized=True)
_, dist = shapely.STRtree(hp).query_nearest(mp, return_distance=True, all_matches=False)
seg = pd.DataFrame({"district": mid.district.values, "km": mid.km.values, "d_km": dist / 1000})
for thr in (10, 20):
    tot = seg.groupby("district").km.sum(); far = seg[seg.d_km > thr].groupby("district").km.sum()
    out[f"pct_major_road_gt{thr}km_from_hospital"] = (far.reindex(tot.index).fillna(0) / tot * 100).round(1)
for nm, col in [("clinics", "clinics_mapped"), ("fuel", "fuel_stations_mapped"), ("rest_areas", "rest_areas_mapped"), ("junctions", "junction_features_mapped"), ("bridges", "bridge_segments_mapped")]:
    g = read(nm, columns=["district", "in_tn"])
    if g is not None: g = g[g.in_tn.astype(bool)]; g["district"] = g.district.map(UNIT); out[col] = g.groupby("district").size()
P = read("parking", columns=["hgv", "district", "in_tn"])
if P is not None: P = P[P.in_tn.astype(bool)]; P["district"] = P.district.map(UNIT); out["parking_hgv_tagged"] = P[P.hgv.notna()].groupby("district").size()
out = out.fillna({c: 0 for c in out.columns if c.endswith(("mapped", "tagged"))}).round(2).reset_index()
out["note"] = "OSM-derived; mapping completeness unknown; hospital access is straight-line to any mapped hospital"
out.to_csv(OUT/"district_infrastructure_indicators.csv", index=False)
print(out.drop(columns="note").describe().round(1).T[["count", "min", "50%", "max"]]); print("\nwrote", OUT/"district_infrastructure_indicators.csv", len(out), "rows")
