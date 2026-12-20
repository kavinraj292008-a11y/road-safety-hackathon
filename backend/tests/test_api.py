"""API tests: run with  python -m pytest backend/tests -q   from the project root."""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
from fastapi.testclient import TestClient
from backend.app.main import app
c = TestClient(app)

def test_health():
    r = c.get("/api/health").json(); assert r["status"] == "ok", r["missing"]; assert r["engine_version"]

def test_overview_totals_match_verified_sources():
    o = c.get("/api/overview").json(); a = {x["year"]: x for x in o["annual"]}
    assert (a[2021]["accidents"], a[2021]["deaths"]) == (55682, 15384)      # equals MoRTH 2021 Tables 5.2 and 5.6
    assert (a[2023]["accidents"], a[2023]["deaths"]) == (67213, 18347)      # equals TN Road Accident Analysis 2023
    assert a[2024]["status"] == "provisional"
    assert len(o["top_priority_districts"]) == 10

def test_districts_list_sort_filter_pagination():
    r = c.get("/api/districts?limit=5").json(); assert r["total"] == 37 and len(r["items"]) == 5
    ranks = [x["priority_rank"] for x in r["items"]]; assert ranks == sorted(ranks) and ranks[0] == 1
    assert c.get("/api/districts?q=madurai").json()["total"] >= 1
    assert c.get("/api/districts?sort=bogus").status_code == 400
    assert c.get("/api/districts?limit=0").status_code == 422

def test_district_detail_and_404():
    top = c.get("/api/districts?limit=1").json()["items"][0]
    d = c.get(f"/api/districts/{top['district_id']}").json()
    assert d["summary"]["priority_rank"] == 1 and d["explanation"] and d["recommendations"]
    assert all(x["evidence_level"] and x["source"] and x["confidence"] for x in d["recommendations"])
    assert "not a prediction" in d["explanation"].lower() or "relative priority ranking" in d["explanation"].lower()
    assert c.get("/api/districts/atlantis").status_code == 404

def test_mayiladuthurai_unit_is_combined():
    d = c.get("/api/districts/nagapattinam-incl-mayiladuthurai").json(); assert d["series"]["years"] == [2021, 2022, 2023]

def test_blackspots():
    r = c.get("/api/blackspots?limit=500").json(); assert r["total"] == 100 and "Historical" in r["reporting_note"]
    assert c.get("/api/blackspots?tier=1").json()["total"] == 11
    assert c.get("/api/blackspots/TN-023").json()["black_spot_code"] == "TN-023"
    assert c.get("/api/blackspots/TN-999").status_code == 404

def test_heavy_vehicles_state_level_and_scrb_figures():
    h = c.get("/api/heavy-vehicles").json(); assert "state only" in h["granularity"]
    t = [x for x in h["vehicle_type_2022_2023"] if x["vehicle_type"] == "Truck / Lorry" and x["year"] == 2023][0]
    assert (t["accidents"], t["deaths"]) == (7556, 2703)

def test_interventions_filters_and_evidence_levels():
    r = c.get("/api/interventions?limit=500").json(); assert r["total"] > 0
    assert {x["evidence_level"].split(" ")[0] for x in r["items"]} <= {"Documented", "Indicated", "Hypothesis", "n/a"}
    assert all(x["district"] for x in r["items"]) and len(r["statewide_programmes"]) >= 3
    h = c.get("/api/interventions?category=Enforcement&evidence_level=Documented").json(); assert all("Enforcement" in x["categories"] for x in h["items"])

def test_infrastructure_and_sources_and_methodology():
    i = c.get("/api/infrastructure").json(); assert len(i["district_indicators"]) == 37 and i["caveats"]
    s = c.get("/api/sources").json(); assert s["count"] >= 10 and any(x["category"].startswith("C.") for x in s["items"])
    assert c.get("/api/sources?category=Excluded").json()["count"] >= 4
    m = c.get("/api/methodology").json(); assert abs(sum(v["weight"] for v in m["dimensions"].values()) - 1) < 1e-9

def test_map_endpoints():
    g = c.get("/api/map/districts").json(); assert len(g["features"]) == 37 and all(f["geometry"] for f in g["features"])
    ls = c.get("/api/map/layers").json(); assert ls[0]["id"] == "districts"
    assert c.get("/api/map/layer/nonsense").status_code == 404

def test_accidents_endpoint():
    r = c.get("/api/accidents?year=2023&limit=500").json(); assert r["total"] == 37
    assert abs(sum(x["deaths"] for x in r["items"]) - 18347) < 1
