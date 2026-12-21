"""RoadRisk AI - FastAPI backend. Serves processed, validated data and the explainable engine's outputs. Read-only."""
import json, os, pathlib
from typing import Optional, List
import numpy as np, pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from . import data as D
from .schemas import Health, DistrictList, DistrictDetail, Paged

app = FastAPI(title="RoadRisk AI API", version="0.2",
              description="Explainable risk-based intervention prioritisation for heavy-vehicle road safety in Tamil Nadu. "
                          "A relative priority ranking built from official, validated data; not a crash-probability model.")

# Allow cross-origin calls when frontend is deployed separately (e.g. Vercel -> Render).
_cors_raw = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:8000,http://127.0.0.1:8000")
_cors_origins = [o.strip() for o in _cors_raw.split(",") if o.strip()]
if _cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors_origins,
        allow_methods=["GET", "OPTIONS"],
        allow_headers=["*"],
    )
J = lambda x: JSONResponse(D.clean(x))
def page(df, limit, offset): return {"total": int(len(df)), "limit": limit, "offset": offset, "items": D.records(df.iloc[offset: offset + limit])}

@app.get("/api/health", response_model=Health, tags=["system"])
def health():
    fs = D.file_status(); miss = [k for k, v in fs.items() if not v]
    ver = None
    if not miss: ver = D.store()["engine_report"].get("engine_version")
    return Health(status="ok" if not miss else "degraded: missing data files", engine_version=ver, data_files=fs, missing=miss, map_layers_available=D.layers_available())

@app.get("/api/overview", tags=["overview"])
def overview():
    S = D.store(); ac = S["acc"]; y = ac.groupby("year")[["accidents", "deaths"]].sum()
    yearly = S["yearly"]; y24 = yearly[yearly.year.astype(str).str.startswith("2024")].iloc[0]
    h1 = S["h1"][["deaths_jan_jun_2023", "deaths_jan_jun_2024", "deaths_jan_jun_2025"]].sum()
    hot = S["hot"]; top = S["priority"].sort_values("priority_rank").head(10)
    return J({"state": "Tamil Nadu",
              "annual": [{"year": int(k), "accidents": int(v.accidents), "deaths": int(v.deaths), "deaths_per_100_accidents": round(v.deaths / v.accidents * 100, 2),
                          "status": "final", "source": "TN district accident table 2021-23 (matches MoRTH 2021, TN report 2023)"} for k, v in y.iterrows()]
                        + [{"year": 2024, "accidents": int(y24.total_accidents), "deaths": int(y24.fatalities), "deaths_per_100_accidents": round(y24.fatalities / y24.total_accidents * 100, 2), "status": "provisional",
                            "source": "TN Road Accident Analysis June 2025, Table 8"}],
              "jan_jun_deaths": {"2023": int(h1.deaths_jan_jun_2023), "2024": int(h1.deaths_jan_jun_2024), "2025": int(h1.deaths_jan_jun_2025), "status": "2025 provisional"},
              "yearly_series": D.records(S["yearly"]),
              "hotspots_2023": {"identified": int(hot.hotspots_total.sum()), "funded": int(hot.hotspots_funded_by_RSF.sum()), "rsf_amount_rs": float(hot.rsf_amount_rs.sum())},
              "black_spots": {"nh_spots_2011_13": int(len(S["spots"])), "fatalities": int(S["spots"].total_fatalities_2011_13.sum()),
                              "nh_black_corridors_2023_25_tamil_nadu": int(S["corridors"].loc[S["corridors"].state_ut == "Tamil Nadu", "black_corridors"].iloc[0])},
              "top_priority_districts": [D.district_row(r) for _, r in top.iterrows()],
              "engine": {"version": S["engine_report"]["engine_version"], "weights": S["engine_report"]["dimensions_weights"], "sensitivity": S["engine_report"]["sensitivity_vs_default_weights"]},
              "notes": ["Priority is a relative ranking among Tamil Nadu's 37 map units, not a prediction of crashes.",
                        "2024 and 2025 figures are provisional; 2025 covers January-June only.",
                        "Nagapattinam and Mayiladuthurai are combined because the boundary file predates the split."]})

@app.get("/api/districts", response_model=DistrictList, tags=["districts"])
def districts(sort: str = Query("priority_rank", description="priority_rank | rate_per_100 | mean_annual_deaths | trend_recent_pct | district"), desc: bool = False,
              band: Optional[str] = None, confidence: Optional[str] = None, q: Optional[str] = None, limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0)):
    pr = D.store()["priority"].copy()
    if band: pr = pr[pr.priority_band.str.lower() == band.lower()]
    if confidence: pr = pr[pr.confidence_level.str.lower() == confidence.lower()]
    if q: pr = pr[pr.district.str.contains(q, case=False)]
    if sort not in pr.columns: raise HTTPException(400, f"cannot sort by '{sort}'")
    pr = pr.sort_values(sort, ascending=not desc)
    return DistrictList(total=len(pr), limit=limit, offset=offset, items=[D.district_row(r) for _, r in pr.iloc[offset: offset + limit].iterrows()])

@app.get("/api/districts/{district_id}", response_model=DistrictDetail, tags=["districts"])
def district_detail(district_id: str):
    r = D.find_district(district_id)
    if r is None: raise HTTPException(404, f"district '{district_id}' not found")
    S = D.store(); name = r.district; ex = S["explain"][name]
    ac = S["acc"][S["acc"].district == name].sort_values("year")
    h1 = S["h1"][S["h1"].map_unit == name][["deaths_jan_jun_2023", "deaths_jan_jun_2024", "deaths_jan_jun_2025", "accidents_jan_jun_2023", "accidents_jan_jun_2024", "accidents_jan_jun_2025"]].sum()
    hot = S["hot"][S["hot"].map_unit == name]; hel = S["helmet"][S["helmet"].map_unit == name]; inf = S["infra"][S["infra"].district == name]
    sp = S["spots"][S["spots"].district_2013 == r.legacy_group]; extra = S["extra_spots"][S["extra_spots"].district_boundary_name == r.legacy_group]
    notes = []
    if str(r.reporting_break_years): notes.append(f"Possible reporting break in {r.reporting_break_years}: 2021-22 figures may not be comparable.")
    if bool(r.blackspot_attribution_ambiguous): notes.append(f"Black spots were recorded under the legacy {r.legacy_group} district, later split; {int(r.blackspot_fatalities_2011_13)} of {int(r.blackspot_fatalities_group)} fatalities are allocated here pro rata to current deaths (assumption).")
    if "Mayiladuthurai" in name: notes.append("Combined unit: Nagapattinam and Mayiladuthurai.")
    notes.append("Black-spot and hotspot data are historical or survey-based and have no coordinates.")
    return D.clean(dict(summary=D.district_row(r), explanation=ex["explanation"], confidence_notes=ex["confidence"]["notes"], dimension_percentiles=ex["dimension_percentiles"],
        evidence=ex["evidence"], series={"years": ac.year.tolist(), "accidents": ac.accidents.tolist(), "deaths": ac.deaths.tolist(), "jan_jun": json.loads(h1.to_json())},
        hotspots=(D.records(hot[["hotspots_survey_1", "hotspots_survey_2", "hotspots_total", "hotspots_funded_by_RSF", "rsf_amount_rs"]].sum().to_frame().T)[0] if len(hot) else {}),
        helmet={"deaths_jan_jun_2025": float(hel.total_jan_jun_2025.sum()) if len(hel) else None, "share_of_deaths_pct": None if pd.isna(r.helmet_share_pct) else float(r.helmet_share_pct)},
        infrastructure=(D.records(inf.drop(columns=["district", "note"], errors="ignore"))[0] if len(inf) else {}),
        blackspots=D.records(sp[["black_spot_code", "location_text", "nh_no_legacy", "total_fatalities_2011_13", "morth_priority_tier", "evidence_level", "suggested_categories", "status"]]) +
                   [{"black_spot_code": x.black_spot_code, "location_text": x.location_text, "nh_no_legacy": x.nh_no_legacy, "total_fatalities_2011_13": None, "morth_priority_tier": None,
                     "evidence_level": f"Additional spot, {int(x.fatalities_2014)} fatalities in 2014", "suggested_categories": "", "status": x.status} for x in extra.itertuples()],
        recommendations=ex["recommendations"], data_notes=notes))

@app.get("/api/accidents", response_model=Paged, tags=["accidents"])
def accidents(year: Optional[int] = None, district: Optional[str] = None, limit: int = Query(200, ge=1, le=500), offset: int = Query(0, ge=0)):
    ac = D.store()["acc"].copy()
    if year: ac = ac[ac.year == year]
    if district: ac = ac[ac.district.str.contains(district, case=False)]
    return page(ac[["district", "year", "accidents", "deaths", "deaths_per_100_accidents", "share_of_state_accidents_pct", "share_of_state_deaths_pct", "accidents_yoy_pct", "deaths_yoy_pct", "data_note"]].fillna(""), limit, offset)

@app.get("/api/heavy-vehicles", tags=["heavy vehicles"])
def heavy_vehicles():
    S = D.store(); veh = S["veh"]; ind = S["hv_ind"]; m = S["matrix"]
    return J({"granularity": "state only: no district-level heavy-vehicle data exists in the supplied files",
              "vehicle_type_2022_2023": D.records(veh[["vehicle_type", "year", "accidents", "deaths", "share_of_accidents_pct", "share_of_deaths_pct", "deaths_per_100_accidents", "accidents_change_pct_recomputed", "deaths_change_pct_recomputed"]]),
              "vehicle_type_source": "TN Road Accident Analysis 2023 (F), Table-12 (SCRB); each accident has one vehicle category (not defined whether at fault or hit)",
              "impacting_vehicle_indicators_2025": D.records(ind), "indicator_source": "MoRTH Road Accidents in India 2025, Annexure 29(a)-(i)",
              "truck_impact_deaths_by_victim_2025": D.records(m[(m.year == 2025) & (m.geography == "Tamil Nadu") & (m.impacting_vehicle == "Trucks/Lorries")][["victim_group", "deaths"]]),
              "road_type_jan_jun": D.records(S["road_type"]), "road_type_source": "TN Road Accident Analysis June 2025 (provisional), Table 15",
              "licence_suspensions": D.records(S["licence"]), "licence_source": "TN Road Accident Analysis June 2025, Table 17 (enforcement activity, not outcomes)",
              "causes_jan_jun_2025": D.records(S["cause"]), "causes_source": "TN Road Accident Analysis June 2025 (provisional), Table 16; police classification",
              "definitions": ["'Impacting vehicle' deaths count deaths where that vehicle type hit the victim, across all victim groups.",
                              "'Truck occupants killed' (victim group) is a different measure and must not be compared with impacting-vehicle deaths.",
                              "Statewide programmes are shown in /api/interventions; they are not targeted by district."],
              "programmes": S["programmes"]})

@app.get("/api/blackspots", response_model=Paged, tags=["black spots"])
def blackspots(district: Optional[str] = None, tier: Optional[int] = Query(None, ge=1, le=5), evidence: Optional[str] = None, q: Optional[str] = None, limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0)):
    sp = D.store()["spots"].copy()
    if district: sp = sp[sp.district_2013.str.contains(district, case=False)]
    if tier: sp = sp[sp.morth_priority_tier == tier]
    if evidence: sp = sp[sp.evidence_level.str.contains(evidence, case=False)]
    if q: sp = sp[sp.location_text.str.contains(q, case=False, na=False)]
    sp = sp.sort_values("engine_rank")
    out = page(sp, limit, offset); out["reporting_note"] = "Historical records (fatality data 2011-13, MoRTH memo 2015). Legacy districts and NH numbers. No coordinates. Not confirmed as current black spots."
    return JSONResponse(D.clean(out))

@app.get("/api/blackspots/{code}", tags=["black spots"])
def blackspot(code: str):
    sp = D.store()["spots"]; m = sp[sp.black_spot_code.str.upper() == code.upper()]
    if not len(m): raise HTTPException(404, f"black spot '{code}' not found")
    return J(D.records(m)[0])

@app.get("/api/infrastructure", tags=["infrastructure"])
def infrastructure():
    S = D.store(); v = S["osm_validation"]
    layers = None
    if v: layers = {k: {"features_in_tamil_nadu": x.get("in_tn_true"), "features_total_extracted": x.get("features")} for k, x in v.items() if isinstance(x, dict) and "features" in x}
    return J({"district_indicators": D.records(S["infra"].drop(columns=["note"], errors="ignore")), "indicator_source": "Derived from OpenStreetMap (extract timestamp 2026-12-14); see /api/sources D02",
              "osm_layer_counts": layers, "osm_layer_counts_note": None if layers else "OSM validation report not found on this machine (data/processed/osm is not committed to Git).",
              "caveats": ["Counts are what is mapped in OpenStreetMap, not what exists.", "Hospital access is straight-line distance to any mapped hospital, not travel time or trauma capability.",
                          "About 3% of mapped hospitals carry an emergency tag; truck-parking tags are almost absent."]})

@app.get("/api/interventions", response_model=Paged, tags=["interventions"])
def interventions(district: Optional[str] = None, evidence_level: Optional[str] = None, category: Optional[str] = None, confidence: Optional[str] = None,
                  limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
    rows = []
    for d, e in D.store()["explain"].items():
        for a in e["recommendations"]: rows.append({"district": d, "priority_rank": e["priority_rank"], **a, "categories": "; ".join(a["categories"])})
    df = pd.DataFrame(rows)
    if district: df = df[df.district.str.contains(district, case=False)]
    if evidence_level: df = df[df.evidence_level.str.contains(evidence_level, case=False)]
    if category: df = df[df.categories.str.contains(category, case=False)]
    if confidence: df = df[df.confidence.str.lower() == confidence.lower()]
    df = df.sort_values(["priority_rank", "intervention"])
    out = page(df, limit, offset); out["statewide_programmes"] = D.store()["programmes"]
    out["evidence_levels"] = {"Documented": "stated in an official source for that place or measured in official district data", "Indicated": "a statistical pattern in official data points to it",
                              "Hypothesis": "plausible, but needs local data before acting"}
    return JSONResponse(D.clean(out))

@app.get("/api/map/layers", tags=["map"])
def map_layers():
    av = D.layers_available()
    return J([{"id": "districts", "label": "District priority (choropleth)", "type": "polygon", "available": True, "url": "/api/map/districts"}] +
             [{"id": k, "label": v, "type": "line" if k == "major_roads" else "point", "available": k in av, "url": f"/api/map/layer/{k}", "attribution": "OpenStreetMap contributors (ODbL)"} for k, v in D.OPTIONAL_LAYERS.items()])

@app.get("/api/map/districts", tags=["map"])
def map_districts(): return JSONResponse(D.store()["map"])

@app.get("/api/map/layer/{layer_id}", tags=["map"])
def map_layer(layer_id: str):
    if layer_id not in D.OPTIONAL_LAYERS: raise HTTPException(404, f"unknown layer '{layer_id}'")
    f = D.WEB / f"{layer_id}.geojson"
    if not f.exists(): raise HTTPException(404, f"layer '{layer_id}' not built on this machine: run scripts/build_web_layers.py")
    return FileResponse(f, media_type="application/geo+json")

@app.get("/api/sources", tags=["sources"])
def sources(category: Optional[str] = None):
    s = D.store()["sources"]
    if category: s = [x for x in s if category.lower() in x["category"].lower()]
    return J({"count": len(s), "categories": {"A. Verified public data": "official reports, statistics and open geodata, checked against totals", "B. Derived indicators": "calculated here from category A; formulas in docs/methodology.md",
              "C. Simulated": "none used", "Excluded": "supplied but unsuitable; kept out of all analysis"}, "items": s})

@app.get("/api/methodology", tags=["sources"])
def methodology():
    cfg = json.load(open(D.ROOT / "backend/app/analytics/risk_config.json")); md = D.ROOT / "docs/methodology.md"
    return J({"version": cfg["version"], "purpose": cfg["purpose"], "normalisation": cfg["normalisation"], "dimensions": cfg["dimensions"], "confidence": cfg["confidence"],
              "sensitivity_scenarios": cfg["sensitivity_scenarios"], "document": md.read_text(encoding="utf-8") if md.exists() else None})

FRONT = D.ROOT / "frontend"
if FRONT.exists(): app.mount("/", StaticFiles(directory=str(FRONT), html=True), name="frontend")
