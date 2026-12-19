# RoadRisk AI: Intervention Engine Methodology (v0.2)

## 1. What the engine is, and is not
It produces (a) a **relative priority ranking** of Tamil Nadu's 37 map units and (b) **rule-based intervention suggestions**, each with evidence, source and confidence.
It is **not** a crash-probability model. No predictive model has been trained or validated, so no accuracy is claimed. A high rank means "look here first" given the official data.
A high accident count is not treated as high risk: burden (how many deaths) and severity (how deadly each crash is) are separate dimensions.

## 2. Geography
District level, 37 map units. Nagapattinam and Mayiladuthurai are combined (the boundary file predates the split). MoRTH black-spot records use 2011-13 districts; where a district was later split (Kanchipuram, Villupuram, Vellore, Tirunelveli) the legacy district's fatalities are shared between its members pro rata to current deaths (an assumption that keeps the total). No road-segment score exists: no source gives coordinates or traffic exposure.

## 3. Priority score
Each dimension becomes a 0-100 percentile among the 37 units; the weighted average is the score. A missing dimension is dropped for that unit and the other weights are re-scaled.

| Dimension | Weight | Measure | Source |
|---|---|---|---|
| Fatality burden | 0.30 | mean annual deaths 2021-23 | TN district accident table (matches MoRTH 2021 and TN report 2023) |
| Crash severity | 0.30 | deaths per 100 accidents, pooled 2021-23, Byar 95% interval | same |
| Documented hazard locations | 0.20 | average of two percentiles: MoRTH black-spot fatalities 2011-13, and hotspots from the 2023 field surveys | MoRTH OM 2015; TN report June 2025 Table-6 |
| Recent trend | 0.15 | % change in deaths Jan-Jun 2025 vs Jan-Jun 2023 (2025 provisional) | TN report June 2025 Table 5(A) |
| Emergency-access gap | 0.05 | % of major-road length >10 km from any mapped hospital | OpenStreetMap |

**Why these weights.** They are policy parameters, not measurements, and are stated openly. Official outcomes (burden + severity) carry 60%. Hazard locations carry 20%: they are the only place-based evidence, but one source is 13+ years old and the other has unstated selection criteria. Trend carries 15%: it compares the same six months in each year and avoids the unexplained 2021-22 jumps, but 2025 is provisional. Access carries 5%: real data show very little variation (0-16.5% of major road beyond 10 km, nothing beyond 20 km), and percentile scoring exaggerates small differences.
**Robustness.** The engine re-ranks under seven alternative weightings and reports each unit's rank range. Current results: rank correlation with the default 0.88-0.96; 8-10 of the top 10 remain. The top ~12 form a tier; the order inside it is not robust (several units have ranges 8+ places wide).

## 4. Confidence (High / Medium / Low)
Starts at 1.0. Penalties: accident base <1,500 in 3 years (-0.15) or <800 (-0.30); flagged reporting break in 2021-22 (-0.20); black spots recorded under a later-split district (-0.10); infrastructure indicators missing (-0.10). High >= 0.80, Medium >= 0.60. It describes data quality for that district, not certainty of its rank. Penalty sizes are judgement calls (see `risk_config.json`).

## 5. Intervention rules and evidence levels
Documented = stated in an official source for that place; Indicated = a statistical pattern in official data; Hypothesis = plausible but needs local data first.

| Rule | Fires when | Level | Category |
|---|---|---|---|
| Audit/treat documented NH black spots | district (or legacy parent) has MoRTH-listed spots | Documented if causes/treatments are in the source text, else Indicated | engineering, junction, signage/lighting, speed, enforcement, emergency access (from source text) |
| Fund unfunded field-survey hotspots | >=50 unfunded hotspots and <=25% funded | Documented | road engineering |
| Helmet enforcement | share of deaths due to non-wearing of helmets (Jan-Jun 2025) is above the state share (9.3%) beyond chance (Wilson 95% lower bound) | Documented | enforcement |
| Severity review | deaths per 100 accidents above state rate beyond chance | Indicated (problem) / Hypothesis (cause) | speed management, enforcement |
| Emergency-care access | severity above state AND >=10% of major road >10 km from a mapped hospital | Indicated, Low confidence | emergency care access |
| Corridor heavy-vehicle enforcement/training | severity above state AND major-road density in top quartile | Hypothesis, Low confidence | heavy-vehicle training, enforcement |
| None | nothing above applies | n/a | says absence of evidence is not evidence of safety |

Spot-level categories come from editable keyword rules applied to the documented causes and treatments of 24 spots; matched words are shown. Driver-fatigue and heavy-vehicle-training measures are never suggested at spot level: no source mentions them there. Heavy-vehicle measures are statewide programmes (state-level MoRTH and SCRB evidence) because no district-level heavy-vehicle data exist.

## 6. Missing-data handling
Missing dimension: dropped and weights re-scaled (listed in `dimensions_used`). Zero black spots/hotspots: scored as no evidence, never as safe. OSM indicators absent: the engine runs without the access dimension and says so in `engine_run_report.json`.

## 7. Known limitations
No population, traffic volume or vehicle-km at district level, so burden favours large districts. Black-spot data are 2011-13 without coordinates. Hotspot criteria unknown. 2025 data are provisional and half-year. Heavy-vehicle data are state level only. OSM emergency tags are about 3% complete. Weights and confidence penalties are judgement parameters. Chengalpattu, Thiruvallur and Chennai have unexplained 2021-22 jumps.

## 8. Change log
v0.2: access weight 0.15 -> 0.05 and fixed 10% rule threshold (percentile scoring exaggerated tiny differences); severity 0.25 -> 0.30; trend now Jan-Jun 2025 vs 2023 (valid for all 37 units) with weight 0.10 -> 0.15; black-spot dimension became "hazard locations" (adds 2023 hotspots); new helmet and hotspot-funding rules.
v0.1: first version (black-spot allocation within split districts, evidence levels, sensitivity analysis).

## 9. What would upgrade the engine
District population (deaths per 100,000), district-level vehicle-type crash records, highway AADT and heavy-vehicle share, coordinates for black spots and hotspots, IIT Madras CoERS reports, and validation on a held-out year once enough years exist.
