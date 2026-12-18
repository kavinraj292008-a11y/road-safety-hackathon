#!/usr/bin/env python3
"""RoadRisk AI - Tamil Nadu OSM extraction (v2: resumable, chunked, with progress output).

Input : southern-zone PBF (read-only) + TN polygons from extract_tn_boundary.py
Output: data/processed/osm/tn.osm.pbf, tn_<layer>.geojson, osm_extraction_summary.json/.md
Usage : python scripts/process_osm.py --pbf C:\\path\\southern-zone-261214.osm.pbf
        add --force to redo layers/clip that already exist
Requires: osmium-tool (CLI), geopandas, pyogrio, shapely, pandas.
"""
import argparse, json, subprocess, shutil, pathlib, hashlib, time, datetime as dt, sys
import geopandas as gpd, pandas as pd
from shapely.geometry import shape
from shapely.validation import make_valid

ROOT = pathlib.Path(__file__).resolve().parents[1]
GEO = ROOT/"data/geospatial"; OUT = ROOT/"data/processed/osm"
ATTRIBUTION = "Contains data (c) OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright"
ROAD_CLASSES = ["motorway","trunk","primary","secondary","tertiary","unclassified","residential",
                "motorway_link","trunk_link","primary_link","secondary_link","tertiary_link"]
def _c(g, k):
    return g[k].fillna("") if k in g.columns else pd.Series("", index=g.index)
# name -> (osmium tag filters, geometry types to export, keep-rule applied after export)
# Geometry types matter: osmium exports a closed area-way TWICE (as LineString w<id> and as MultiPolygon a<id>)
# unless told otherwise, and also exports tagged nodes that merely belong to a matching way.
LAYERS = {
  "roads":      (["w/highway=" + ",".join(ROAD_CLASSES)], "linestring",
                 lambda g: _c(g,"highway").isin(ROAD_CLASSES)),
  "bridges":    (["w/bridge"], "linestring",
                 lambda g: _c(g,"bridge").ne("") & _c(g,"bridge").ne("no")),
  "junctions":  (["n/highway=motorway_junction,traffic_signals,mini_roundabout,stop,give_way", "w/junction"], "point,linestring",
                 lambda g: _c(g,"highway").isin(["motorway_junction","traffic_signals","mini_roundabout","stop","give_way"]) | _c(g,"junction").ne("")),
  "hospitals":  (["nwr/amenity=hospital","nwr/healthcare=hospital"], "point,polygon",
                 lambda g: _c(g,"amenity").eq("hospital") | _c(g,"healthcare").eq("hospital")),
  "clinics":    (["nwr/amenity=clinic,doctors","nwr/healthcare=clinic,centre"], "point,polygon",
                 lambda g: _c(g,"amenity").isin(["clinic","doctors"]) | _c(g,"healthcare").isin(["clinic","centre"])),
  "fuel":       (["nwr/amenity=fuel"], "point,polygon",
                 lambda g: _c(g,"amenity").eq("fuel")),
  "rest_areas": (["nwr/highway=rest_area,services","nwr/tourism=caravan_site"], "point,polygon",
                 lambda g: _c(g,"highway").isin(["rest_area","services"]) | _c(g,"tourism").eq("caravan_site")),
  "parking":    (["nwr/amenity=parking"], "point,polygon",
                 lambda g: _c(g,"amenity").eq("parking")),
}
TAGS = ["name","name:en","name:ta","ref","highway","bridge","junction","amenity","healthcare","emergency",
        "operator","operator:type","beds","lanes","maxspeed","surface","oneway","lit","hgv","access",
        "parking","tourism","capacity","fuel:diesel","opening_hours","phone","website"]
CHUNK = 100_000
T0 = time.time()
def log(*a): print(f"[{time.time()-T0:7.0f}s]", *a, flush=True)

def run(cmd):
    log("$", " ".join(map(str, cmd)))
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode: sys.exit(f"FAILED: {r.stderr}")
    return r.stdout

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 24), b""): h.update(b)
    return h.hexdigest()

def read_chunks(path):
    """Stream an osmium geojsonseq file; keep only needed tags + OSM id (e.g. 'w123')."""
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.lstrip("\x1e").strip()
            if not line: continue
            o = json.loads(line); p = o.get("properties") or {}
            rec = {k: p[k] for k in TAGS if k in p}
            rec["osm_id"] = o.get("id") or p.get("@id")
            rec["geometry"] = shape(o["geometry"]) if o.get("geometry") else None
            rows.append(rec)
            if len(rows) >= CHUNK:
                yield gpd.GeoDataFrame(rows, geometry="geometry", crs=4326); rows = []
    if rows: yield gpd.GeoDataFrame(rows, geometry="geometry", crs=4326)

def assign_district(g, districts):
    """District via polygon-contains-point join (fast: polygons are the prepared side)."""
    pts = gpd.GeoDataFrame({"i": range(len(g))}, geometry=g.geometry.representative_point().values, crs=4326)
    j = gpd.sjoin(districts, pts, predicate="contains")
    j = j.drop_duplicates("i").set_index("i")
    g = g.reset_index(drop=True)
    g["district"] = j["district"].reindex(range(len(g))).values
    g["dtcode"] = j["dtcode"].reindex(range(len(g))).values
    return g

def process_layer(name, tn_pbf, districts, force):
    out = OUT/f"tn_{name}.geojson"; stat_f = OUT/f"_stat_{name}.json"
    if out.exists() and stat_f.exists() and not force:
        log(f"{name}: already done, skipping (use --force to redo)"); return json.load(open(stat_f))
    f_pbf = OUT/f"_{name}.osm.pbf"; gj = OUT/f"_{name}.geojsonseq"
    filters, gtypes, keep = LAYERS[name]
    run(["osmium","tags-filter","--overwrite","-o",str(f_pbf),str(tn_pbf),*filters])
    run(["osmium","export","--overwrite","-f","geojsonseq","--add-unique-id=type_id",f"--geometry-types={gtypes}","-o",str(gj),str(f_pbf)])
    if gj.stat().st_size == 0:
        s = {"features": 0}; json.dump(s, open(stat_f,"w")); return s
    parts, n_raw, n_invalid = [], 0, 0
    for k, g in enumerate(read_chunks(gj), 1):
        n_raw += len(g)
        g = g[~g.geometry.isna() & ~g.geometry.is_empty]
        g = g[keep(g)]
        bad = ~g.is_valid; n_invalid += int(bad.sum())
        if bad.any(): g.loc[bad, "geometry"] = g.loc[bad, "geometry"].apply(make_valid)
        parts.append(assign_district(g, districts))
        log(f"{name}: chunk {k} done, {n_raw:,} features read")
    if not parts or sum(len(x) for x in parts) == 0:
        s = {"features_raw": n_raw, "features": 0}; json.dump(s, open(stat_f, "w"))
        for p in (f_pbf, gj): p.unlink()
        log(f"{name}: no features found"); return s
    g = pd.concat(parts, ignore_index=True); g = gpd.GeoDataFrame(g, geometry="geometry", crs=4326)
    n_dups = int(g.osm_id.duplicated().sum()); g = g.drop_duplicates("osm_id", ignore_index=True)
    g["in_tn"] = g["district"].notna()
    g["attribution"] = "(c) OpenStreetMap contributors, ODbL"
    cols = [c for c in TAGS if c in g.columns]
    g = g[["osm_id"] + cols + ["district","dtcode","in_tn","attribution","geometry"]]
    log(f"{name}: writing {out.name}"); g.to_file(out, driver="GeoJSON")
    s = {"features_raw": n_raw, "features": int(len(g)), "invalid_repaired": n_invalid, "duplicate_ids_removed": n_dups,
         "no_district_assigned": int(g.district.isna().sum()),
         "geom_types": g.geom_type.value_counts().to_dict(), "bytes": out.stat().st_size,
         "tag_fill_pct": {c: round(100*g[c].notna().mean(), 1) for c in cols if g[c].notna().any()}}
    if name == "roads":
        s["by_highway_class"] = g.highway.value_counts().to_dict()
        s["length_km_by_class"] = (g.to_crs(3857).length.groupby(g.highway).sum()/1000).round(1).to_dict()
    if name == "hospitals":
        s["with_emergency_tag"] = int(g["emergency"].notna().sum()) if "emergency" in g else 0
        s["with_name"] = int(g["name"].notna().sum()) if "name" in g else 0
    if name == "parking":
        s["tagged_hgv"] = int(g["hgv"].notna().sum()) if "hgv" in g else 0
        s["note"] = "Parking is NOT assumed to be a truck rest area; only hgv-tagged features are candidates."
    json.dump(s, open(stat_f, "w"), default=str)
    for p in (f_pbf, gj): p.unlink()
    return s

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--pbf", required=True)
    ap.add_argument("--strategy", default="complete_ways", choices=["simple","complete_ways","smart"])
    ap.add_argument("--force", action="store_true", help="redo all layers"); ap.add_argument("--reclip", action="store_true", help="redo the Tamil Nadu clip"); a = ap.parse_args()
    src = pathlib.Path(a.pbf); OUT.mkdir(parents=True, exist_ok=True)
    if not shutil.which("osmium"): sys.exit("osmium-tool not found")
    districts = gpd.read_file(GEO/"tn_districts.geojson")[["district","dtcode","geometry"]]
    summary = {"run_utc": dt.datetime.now(dt.timezone.utc).isoformat(), "attribution": ATTRIBUTION,
               "source_pbf": {"name": src.name, "bytes": src.stat().st_size, "sha256_before": sha(src)}}
    info = json.loads(run(["osmium","fileinfo","-e","-j",str(src)]))
    summary["source_pbf"].update(header=info.get("header"), data_bbox=info.get("data",{}).get("bbox"),
                                 counts=info.get("data",{}).get("count"))
    tn_pbf = OUT/"tn.osm.pbf"
    if tn_pbf.exists() and tn_pbf.stat().st_size > 0 and not a.reclip:
        log("tn.osm.pbf exists, skipping clip")
    else:
        run(["osmium","extract","-p",str(GEO/"tn_state_buffer1km.geojson"),"-s",a.strategy,"--overwrite","-o",str(tn_pbf),str(src)])
    tinfo = json.loads(run(["osmium","fileinfo","-e","-j",str(tn_pbf)]))
    summary["tn_pbf"] = {"bytes": tn_pbf.stat().st_size, "bbox": tinfo["data"].get("bbox"),
                         "counts": tinfo["data"].get("count"), "strategy": a.strategy}
    summary["layers"] = {n: process_layer(n, tn_pbf, districts, a.force) for n in LAYERS}
    summary["source_pbf"]["sha256_after"] = sha(src)
    summary["source_pbf"]["unchanged"] = summary["source_pbf"]["sha256_before"] == summary["source_pbf"]["sha256_after"]
    json.dump(summary, open(OUT/"osm_extraction_summary.json","w"), indent=2, default=str)
    with open(OUT/"osm_extraction_summary.md","w",encoding="utf-8") as f:
        f.write(f"# OSM extraction summary\n\n{ATTRIBUTION}\n\nSource: {src.name} (unchanged: {summary['source_pbf']['unchanged']})\n\n")
        f.write("| Layer | Features | Invalid repaired | No district | Size (MB) |\n|---|---|---|---|---|\n")
        for k, v in summary["layers"].items():
            f.write(f"| {k} | {v.get('features',0)} | {v.get('invalid_repaired','-')} | {v.get('no_district_assigned','-')} | {v.get('bytes',0)/1e6:.1f} |\n")
    print(open(OUT/"osm_extraction_summary.md", encoding="utf-8").read())

if __name__ == "__main__": main()
