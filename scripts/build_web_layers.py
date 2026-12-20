#!/usr/bin/env python3
"""Build slim map layers for the dashboard from the processed OSM layers (run on the machine that holds data/processed/osm/).
Outputs data/web/{major_roads,hospitals,fuel,rest_areas}.geojson. Only features inside Tamil Nadu (in_tn = true); points for areas; roads simplified (~30 m)."""
import argparse, pathlib, geopandas as gpd
ROOT = pathlib.Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser(); ap.add_argument("--osm", default=str(ROOT/"data/processed/osm")); ap.add_argument("--out", default=str(ROOT/"data/web")); a = ap.parse_args()
OSM, OUT = pathlib.Path(a.osm), pathlib.Path(a.out); OUT.mkdir(parents=True, exist_ok=True)
MAJOR = ["motorway", "trunk", "primary"]
def save(g, name):
    g.to_file(OUT/f"{name}.geojson", driver="GeoJSON", COORDINATE_PRECISION=5); print(f"{name}: {len(g)} features, {(OUT/f'{name}.geojson').stat().st_size/1e6:.1f} MB")
f = OSM/"tn_roads.geojson"
if f.exists():
    r = gpd.read_file(f, engine="pyogrio", where="highway IN (" + ",".join(f"'{x}'" for x in MAJOR) + ")", columns=["highway", "ref", "name", "in_tn"])
    r = r[r.in_tn.astype(bool)].copy(); r["geometry"] = r.geometry.simplify(0.0003); save(r[["highway", "ref", "name", "geometry"]], "major_roads")
for layer, name in (("hospitals", "hospitals"), ("fuel", "fuel"), ("rest_areas", "rest_areas")):
    f = OSM/f"tn_{layer}.geojson"
    if not f.exists(): print(layer, "layer file not found, skipped"); continue
    cols = ["name", "in_tn"] + (["emergency"] if layer == "hospitals" else [])
    g = gpd.read_file(f, engine="pyogrio", columns=cols); g = g[g.in_tn.astype(bool)].copy(); g["geometry"] = g.geometry.representative_point()
    if layer == "hospitals": g["emergency_tag"] = g.emergency.notna()
    save(g[["name", "emergency_tag", "geometry"] if layer == "hospitals" else ["name", "geometry"]], name)
