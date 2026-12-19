# RoadRisk AI: Intervention Engine Methodology (v0.1)

## 1. What the engine is, and is not
It produces (a) a **relative priority ranking** of Tamil Nadu's 37 map units and (b) **rule-based intervention suggestions**, each with evidence, source and confidence.
It is **not** a crash-probability model. No predictive model has been trained or validated, so no accuracy is claimed. A high rank means "look here first" given the official data, not "a crash is likely here".
A high accident count is not treated as high risk: burden (how many deaths) and severity (how deadly each crash is) are separate dimensions.

## 2. Geography
District level only, for 37 map units. Nagapattinam and Mayiladuthurai are combined (boundary file predates the split). Black-spot records use 2011-2013 districts; where a district was later split (Kanchipuram, Villupuram, Vellore, Tirunelveli), the legacy district's fatalities are shared between its members pro rata to current deaths (an assumption that conserves the total). No road-segment score exists because no source provides coordinates or traffic exposure.

## 3. Priority score
Each dimension is converted to a 0-100 percentile among the 37 units, then combined with weights. If a dimension is missing for a unit, it is dropped for that unit and the remaining weights are re-scaled to sum to 1.

| Dimension | Weight | Measure | Source |
|---|---|---|---|
| Fatality burden | 0.30 | mean annual deaths 2021-23 | TN district accident table (verified vs MoRTH 2021, TN report 2023) |
| Crash severity | 0.25 | deaths per 100 accidents, pooled 2021-23, Byar 95% interval | same |
| Black-spot history | 0.20 | fatalities at MoRTH-listed NH black spots, 2011-13 | MoRTH OM 08-Oct-2015 Annexure I |
| Trend | 0.10 | % change in deaths 2023 vs 2021; dropped where a reporting break is flagged | same as burden |
| Emergency-access gap | 0.15 | % of major-road length >10 km from any mapped hospital (optional until indicators are generated) | OpenStreetMap |

**Why these weights.** They are policy parameters, not measured quantities, and are stated openly. Official outcome data (burden + severity) carries the most weight (55%). Black spots carry 20% because they are the only place-specific hazard evidence but are 13+ years old. Trend gets 10% because three years is short and some series have breaks. Access gets 15% because delay to care matters for survival, but the data are weak, so the dimension is optional and flagged low-confidence.
**Robustness instead of false precision.** The engine re-ranks under six alternative weightings (equal weights, outcomes only, burden-heavy, severity-heavy, no black spots, no trend) and reports each unit's rank range. On the current data, rank correlation with the default is 0.78-0.97 and 7-9 of the top 10 stay in the top 10.

## 4. Confidence (High / Medium / Low)
Starts at 1.0. Penalties: accident base below 1,500 in 3 years (-0.15) or below 800 (-0.30); flagged reporting break (-0.20); black spots recorded under a later-split district (-0.10); infrastructure indicators not loaded (-0.10). High >= 0.80, Medium >= 0.60. Penalty sizes are judgement calls, documented in `risk_config.json`.

## 5. Intervention rules and evidence levels
- **Documented**: the source text for that location states it (for example a cause or treatment in the 2011 police list).
- **Indicated**: a statistical pattern in official data points to the problem.
- **Hypothesis**: plausible, but no direct evidence in our data; local data are needed first.

| Rule | Fires when | Evidence level | Categories |
|---|---|---|---|
| Audit and treat documented NH black spots | district (or legacy parent) has listed spots | Documented if causes/treatments exist, else Indicated | engineering, junction, signage/lighting, speed, enforcement, emergency access, as found in the source text |
| Severity review | deaths per 100 accidents is above the state rate beyond chance (interval excludes it) | Indicated (problem) / Hypothesis (cause) | speed management, enforcement |
| Emergency-care access | severity above state AND access gap in top quartile (needs OSM indicators) | Indicated, Low confidence | emergency care access |
| Corridor heavy-vehicle enforcement/training | severity above state AND major-road density in top quartile (needs OSM indicators) | Hypothesis, Low confidence | heavy-vehicle training, enforcement |
| None | nothing above applies | n/a | states that absence of evidence is not evidence of safety |

Spot-level categories come from keyword rules (editable in the config) applied to the documented causes and treatments of 24 spots; the matched words are shown. **Driver-fatigue and heavy-vehicle-training measures are never suggested at spot level, because no source mentions them there.** Heavy-vehicle measures are issued as statewide programmes (state-level MoRTH and SCRB evidence), not targeted by district, because no district-level heavy-vehicle data exist.

## 6. Missing-data handling
Missing dimension: dropped, weights re-scaled, listed in `dimensions_used`. Zero black spots: scored as zero evidence, never as safe. Flagged reporting break: trend not used. OSM indicators absent: engine runs without the access dimension and says so in `engine_run_report.json`.

## 7. Known limitations
No population, traffic volume, vehicle-km or injury data at district level, so burden favours large districts. Black-spot data are 2011-13 without coordinates. Heavy-vehicle data are state-level only. OSM hospital tags for emergency care are about 3% complete. The weights and confidence penalties are judgement parameters. Chengalpattu, Thiruvallur and Chennai have unexplained 2021-22 jumps.

## 8. What would upgrade the engine
District population (deaths per 100,000), district-level vehicle-type crash records, highway AADT and heavy-vehicle share, coordinates for black spots (official or by documented geocoding), IIT Madras CoERS reports, and a validation against a held-out year once enough years exist.
