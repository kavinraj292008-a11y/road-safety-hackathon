# RoadRisk AI
**An explainable, risk-based intervention prioritisation system for heavy-vehicle road safety in Tamil Nadu.**

RoadRisk AI is a decision-support prototype. It answers five questions for road-safety authorities: where the burden is highest, why, which factors contribute, which intervention to consider first, and how strong the evidence is. It is **a relative priority ranking built from official data, not a crash-probability model**, and no machine-learning model has been trained (see "Why no ML yet").

## What is in the prototype
| Module | Status | What it does |
|---|---|---|
| 1 District severity | Working | 37 map units, 2021-2023 accidents, deaths, deaths per 100 accidents, Jan-Jun 2023-25 trend, interactive map |
| 2 Black-spot intelligence | Working (historical data) | 100 MoRTH NH black spots (2011-13) with documented causes/treatments, 2023 hotspots and Road Safety Fund coverage, 2026 corridor counts |
| 3 Heavy-vehicle safety | Working (state level only) | Truck/lorry/bus statistics, impacting-vehicle matrix, vulnerable-road-user share, road type, licence suspensions |
| 4 Infrastructure assessment | Working | OSM roads, bridges, junctions, hospitals, fuel, rest areas, parking; district indicators; hospital-distance indicator |
| 5 Explainable intervention engine | Working (v0.2) | Weighted percentile priority score, sensitivity analysis, rule-based recommendations labelled Documented / Indicated / Hypothesis with source and confidence |
| 6 Government decision dashboard | Working | Seven pages: Overview, District Analysis, Black-Spot Intelligence, Heavy-Vehicle Safety, Infrastructure Assessment, Intervention Prioritisation, Data Sources and Methodology |

## Quick start (Windows, conda)
```powershell
conda activate roadrisk
python -m pip install -r requirements.txt
python -m uvicorn backend.app.main:app --port 8000
```
Open http://localhost:8000 (dashboard) and http://localhost:8000/docs (interactive API documentation).
Run the tests with `python -m pytest backend/tests -q`.

Optional map layers (hospitals, fuel stations, rest areas, major roads) need the processed OSM files and one extra step: `python scripts/build_web_layers.py`.

## Live Link
https://road-safety-hackathon-swart.vercel.app/

## Architecture
```
data/raw (never modified) --> scripts/ (reproducible processing) --> data/processed (CSV/JSON/GeoJSON)
                                                                         |
                       backend/app/analytics (engine) --> backend/app (FastAPI, read-only) --> frontend (dashboard)
```
Backend: Python, FastAPI, pandas, GeoPandas. Frontend: HTML, Tailwind (CDN), Leaflet, Plotly. The map and chart libraries load from CDNs, so the browser needs internet access.

## Pipeline (run in this order to rebuild everything from the raw files)
1. `scripts/extract_tn_boundary.py` - Tamil Nadu district polygons from the Survey of India KMZ
2. `scripts/process_osm.py`, `scripts/validate_osm.py` - clip the OSM PBF to Tamil Nadu, extract and validate 8 layers
3. `scripts/process_districts.py` - district accidents 2021-23, checked against MoRTH and the Tamil Nadu report
4. `scripts/process_blackspots.py` - black spots (MoRTH 2015, police list 2011, 2014 additions, 2026 corridors)
5. `scripts/process_heavy_vehicles.py` - heavy-vehicle tables (state level)
6. `scripts/process_tn_monthly_2025.py` - June 2025 report: district hotspots, helmet deaths, recent trend, state tables
7. `scripts/build_district_infrastructure.py` - district road and hospital indicators from OSM
8. `scripts/run_risk_engine.py` - the engine: ranking, explanations, recommendations
9. `scripts/build_web_layers.py` (optional) - slim map layers for the dashboard

Every script checks its output against totals printed in the source documents and writes a validation report.

## API
| Endpoint | Purpose |
|---|---|
| `/api/health` | data files present, engine version, map layers |
| `/api/overview` | state totals, provisional 2024/2025, top priority districts, engine info |
| `/api/districts`, `/api/districts/{id}` | ranking (sort, filter, paginate) and full explanation per district |
| `/api/accidents` | district-year table |
| `/api/heavy-vehicles` | state-level heavy-vehicle evidence and definitions |
| `/api/blackspots`, `/api/blackspots/{code}` | historical black-spot register |
| `/api/infrastructure` | district infrastructure indicators and OSM layer counts |
| `/api/interventions` | recommendations (filter by evidence level, category, confidence) and statewide programmes |
| `/api/map/layers`, `/api/map/districts`, `/api/map/layer/{id}` | map data |
| `/api/sources`, `/api/methodology` | source registry and engine methodology |

## Data integrity rules followed
- Three categories are never mixed: verified public data, derived indicators, simulated data (none used).
- No accident record, coordinate, black spot or statistic is invented. Datasets of doubtful origin (a suspected synthetic accident file, an undecodable encoded file, a Sri Lankan file, a hospital directory without coordinates) are excluded and listed in the sources page.
- Historical black spots carry their reporting years and are never presented as current.
- Heavy-vehicle evidence is shown at state level only; no district figures are derived from state totals.

## Why no ML yet
District-year data give 74 learning rows and two measurements; a "same as last year" forecast already has a 4.8% median error. A model trained on the supplied large accident files would report impressive accuracy that means nothing for Tamil Nadu, because those files are synthetic, undecodable or from another country. Conditions for starting (crash-level records with coordinates and dates, exposure data, a pre-registered temporal validation) are in `docs/submission_notes.md`.

## Known limitations
See the dashboard's Data Sources and Methodology page and `docs/methodology.md`. In short: provisional 2025 data; black spots are 2011-13 with no coordinates; no district population or traffic volumes; OSM completeness unknown; weights are stated policy choices (tested by sensitivity analysis).

## Not implemented (future work)
PostGIS database with spatial queries (the prototype reads processed files); React/TypeScript frontend; road-segment scoring (needs coordinates and traffic counts); a validated predictive model; IIT Madras CoERS reports, highway AADT and district-level heavy-vehicle records (to be requested from the official sources).

## TEAM MEMBERS
1. KAVIN RAJ A
2. DISVAN S
3. KARUNYA PRIYA NS
4. THARNIKA N

## DEMO VIDEO LINK
'https://drive.google.com/file/d/1ficE-3fgCJ_eQTKR6v2bsCxw1cN0SJWa/view?usp=drive_link'

## Attribution
Contains data (c) OpenStreetMap contributors, ODbL 1.0. District boundaries: Survey of India. Statistics: MoRTH and the Commissionerate of Transport and Road Safety, Tamil Nadu.
