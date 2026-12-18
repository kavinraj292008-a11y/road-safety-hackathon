#!/usr/bin/env python3
"""RoadRisk AI - validate the Tamil Nadu OSM layers.
Checks per layer: CRS, null/empty/invalid geometry, duplicate osm_id, in_tn vs district,
and for features with no district: how far outside the Tamil Nadu polygon they are.
Writes data/processed/osm/osm_validation_report.(json|md) and qa/<layer>_no_district.geojson (read-only on the layers)."""
import argparse, json, pathlib, numpy as np, pandas as pd, geopandas as gpd, shapely
ROOT = pathlib.Path(__file__).resolve().parents[1]
LAYERS = ["roads","bridges","junctions","hospitals","clinics","fuel","rest_areas","parking"]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--dir", default=str(ROOT/"data/processed/osm"))
    ap.add_argument("--geo", default=str(ROOT/"data/geospatial")); a = ap.parse_args()
    D = pathlib.Path(a.dir); (D/"qa").mkdir(exist_ok=True)
    state = gpd.read_file(pathlib.Path(a.geo)/"tn_state.geojson").to_crs(32644).geometry.union_all()
    report = {}
    for name in LAYERS:
        f = D/f"tn_{name}.geojson"
        if not f.exists(): report[name] = {"status": "file missing"}; continue
        g = gpd.read_file(f)
        r = {"features": len(g), "crs": str(g.crs), "crs_ok": g.crs is not None and g.crs.to_epsg() == 4326}
        r["null_or_empty_geometry"] = int((g.geometry.isna() | g.geometry.is_empty).sum())
        valid = g.geometry.dropna()
        r["invalid_geometry"] = int((~valid.is_valid).sum())
        r["duplicate_osm_id"] = int(g.osm_id.duplicated().sum())
        r["missing_osm_id"] = int(g.osm_id.isna().sum())
        r["geom_types"] = g.geom_type.value_counts().to_dict()
        r["in_tn_true"] = int(g.in_tn.astype(bool).sum())
        r["in_tn_false"] = int((~g.in_tn.astype(bool)).sum())
        r["in_tn_matches_district"] = bool((g.in_tn.astype(bool) == g.district.notna()).all())
        r["lon_lat_bounds"] = [round(x, 3) for x in g.total_bounds]
        out = g[~g.in_tn.astype(bool)]
        if len(out):
            pts = gpd.GeoSeries(out.geometry.representative_point(), crs=4326).to_crs(32644)
            dist = shapely.distance(pts.values, state)
            bins = pd.cut(pd.Series(dist), [-1, 1000, 10000, 50000, 1e12], labels=["<=1km","1-10km","10-50km",">50km"])
            r["no_district_distance_from_tn"] = bins.value_counts().reindex(["<=1km","1-10km","10-50km",">50km"]).astype(int).to_dict()
            r["no_district_max_km"] = round(float(dist.max())/1000, 1)
            keep = [c for c in ["osm_id","name","highway","amenity","healthcare","geometry"] if c in out.columns]
            q = out[keep].copy(); q["km_from_tn"] = (dist/1000).round(2)
            if name == "roads": q = q.sort_values("km_from_tn", ascending=False).head(5000)
            q.to_file(D/"qa"/f"{name}_no_district.geojson", driver="GeoJSON")
        r["pass"] = bool(r["crs_ok"] and r["null_or_empty_geometry"] == 0 and r["invalid_geometry"] == 0
                         and r["duplicate_osm_id"] == 0 and r["in_tn_matches_district"])
        report[name] = r; print(name, "PASS" if r["pass"] else "CHECK", flush=True)
    json.dump(report, open(D/"osm_validation_report.json", "w"), indent=2, default=str)
    with open(D/"osm_validation_report.md", "w", encoding="utf-8") as m:
        m.write("# OSM validation report\n\n| Layer | Features | Invalid geom | Dup IDs | In TN | Not in TN | <=1 km | 1-10 km | 10-50 km | >50 km | Result |\n|---|---|---|---|---|---|---|---|---|---|---|\n")
        for k, r in report.items():
            if "features" not in r: m.write(f"| {k} | missing |||||||||\n"); continue
            d = r.get("no_district_distance_from_tn", {})
            m.write(f"| {k} | {r['features']} | {r['invalid_geometry']} | {r['duplicate_osm_id']} | {r['in_tn_true']} | {r['in_tn_false']} | "
                    f"{d.get('<=1km','-')} | {d.get('1-10km','-')} | {d.get('10-50km','-')} | {d.get('>50km','-')} | {'PASS' if r['pass'] else 'CHECK'} |\n")
    print(open(D/"osm_validation_report.md", encoding="utf-8").read())
if __name__ == "__main__": main()
