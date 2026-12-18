"""Extract Tamil Nadu district polygons from district_nwic.kmz (Survey of India).
Outputs GeoJSON for districts, a dissolved state polygon, and a validation report."""
import zipfile, json, sys, tempfile, pathlib
import geopandas as gpd
from shapely.validation import make_valid, explain_validity

ROOT = pathlib.Path(__file__).resolve().parents[1]
KMZ = ROOT/"data/raw/DATASETS/district_nwic.kmz"
OUT = ROOT/"data/geospatial"
OUT.mkdir(parents=True, exist_ok=True)

with tempfile.TemporaryDirectory() as t:
    zipfile.ZipFile(KMZ).extractall(t)
    kml = next(pathlib.Path(t).glob("*.kml"))
    g = gpd.read_file(kml, engine="pyogrio")

tn = g[g["state_name"].str.strip().str.lower()=="tamil nadu"].copy()
keep = ["objectid","state","stcode","district","dtcode","state_name","src_agency","geometry"]
tn = tn[keep].reset_index(drop=True)
tn["district"] = tn["district"].str.strip()

report = {"source":"Survey of India district boundaries (district_nwic.kmz)",
          "districts": int(len(tn)), "crs": str(tn.crs)}
bad = tn[~tn.is_valid]
report["invalid_before_repair"] = [{"district":r.district,"reason":explain_validity(r.geometry)} for r in bad.itertuples()]
tn["geometry"] = tn.geometry.apply(lambda x: x if x.is_valid else make_valid(x))
report["invalid_after_repair"] = int((~tn.is_valid).sum())
report["empty_geometries"] = int(tn.is_empty.sum())
report["duplicate_dtcode"] = int(tn.dtcode.duplicated().sum())
report["duplicate_names"] = int(tn.district.duplicated().sum())
report["bounds_lonlat"] = [round(x,4) for x in tn.total_bounds]
tn.to_file(OUT/"tn_districts.geojson", driver="GeoJSON")
state = tn.dissolve(by="state_name", as_index=False)[["state_name","geometry"]]
state.to_file(OUT/"tn_state.geojson", driver="GeoJSON")
# simplified buffer polygon (~1 km) helps catch roads that hug the border during clipping
(state.to_crs(3857).buffer(1000).to_crs(4326)).to_file(OUT/"tn_state_buffer1km.geojson", driver="GeoJSON")
report["district_list"] = sorted(zip(tn.dtcode, tn.district))
json.dump(report, open(OUT/"tn_boundary_validation.json","w"), indent=2, default=str)
print(json.dumps({k:v for k,v in report.items() if k!="district_list"}, indent=2, default=str))
print(len(tn),"districts"); print(*[d for _,d in report["district_list"]], sep=", ")
