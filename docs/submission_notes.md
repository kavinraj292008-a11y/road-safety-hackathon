# Submission notes: pitch, demo script and honest answers

## 30-second pitch
Tamil Nadu recorded 67,213 road accidents and 18,347 deaths in 2023. Authorities have limited money, so the question is where to act first and with what. RoadRisk AI ranks the state's 37 map units using verified official data, explains every ranking in plain language, and recommends interventions, each labelled by how strong its evidence is (Documented, Indicated, Hypothesis) with a source and a confidence rating. It never claims more than the data support.

## Five-minute demo (in this order)
1. **Overview**: 2023 totals, provisional 2024 and January-June 2025 (deaths 11.6% lower than the same months of 2024), ten highest-priority districts. Point out the source line under every chart.
2. **District Analysis**: change the map colouring (priority, severity, burden, trend). Click Tiruchirappalli: read the explanation, the rank range, the confidence and the recommendations. Click Perambalur: highest severity but rank 17, to show that rank and severity are different questions and that recommendations come from rules, not from rank.
3. **Black-Spot Intelligence**: banner says the data are historical; filter by tier; open a spot with documented causes and treatments; show the hotspot funding chart (Chennai: 175 identified, none funded).
4. **Heavy-Vehicle Safety**: state-level banner; 14.2% of Tamil Nadu deaths involved a truck as the impacting vehicle (India 18.6%); 83.3% of those deaths were pedestrians, cyclists or two-wheeler riders (India 62.3%).
5. **Intervention Prioritisation**: filter to Documented; show the statewide programmes.
6. **Data Sources and Methodology**: weights and why, the robustness table, the list of excluded datasets, and the limitations. End here.

## What is verified (say this with confidence)
- 2021 totals equal MoRTH Tables 5.2 and 5.6 (55,682 accidents, 15,384 deaths); 2022-23 totals and 20 district values equal the Tamil Nadu 2023 report.
- Every table extracted from the June 2025 report equals its own TOTAL row; district helmet deaths sum to the state figure (803).
- MoRTH 2025 matrices sum to 18,503 deaths for Tamil Nadu and 184,769 for India, as published.
- 100 black spots: codes contiguous, yearly figures sum to totals, 25 spots cross-checked between two independent sources.
- OSM layers passed geometry, duplicate-ID and in-Tamil-Nadu checks; the source file was proven unchanged by a hash.
- 11 automated API tests pass; each script writes a validation report.

## What is NOT claimed (say this too)
- The ranking is relative. It is not a probability of crashes and has no accuracy figure, because no model was trained.
- Black spots are 2011-13 records without coordinates; they are labelled historical everywhere.
- 2024 and 2025 figures are provisional.
- Heavy-vehicle evidence is state level: no district figures were created.
- The weights are stated policy choices; the ranking was re-computed under seven alternatives (rank correlation 0.88-0.96; 8 to 10 of the top 10 unchanged), so treat the top group as a tier.

## Likely questions and straight answers
**Why no machine learning?** With 37 districts and three years there are 74 learning rows and two measurements; "same as last year" already has a 4.8% median error. The large accident files we were given are synthetic, undecodable or from another country, so a model trained on them would look accurate and mean nothing. We start training when we have crash-level records with coordinates and dates over several years, exposure data (traffic counts, population), and a validation plan fixed in advance: train on earlier years, test on a later year; first model a standard statistical model (negative-binomial regression with empirical Bayes), and gradient boosting only if it beats it.
**How accurate is it?** We do not claim a prediction accuracy. We claim the inputs are verified and the ranking is stable under reasonable alternative weights, and we show the rank range for each district.
**Why is district X first?** Open its page: the explanation lists the three strongest drivers with numbers and the data caveats.
**Why is a district with high severity not ranked higher?** Priority combines burden (how many deaths) and severity; a small district can be severe but low-burden. The severity rule still fires and recommends a review.
**Why no PostGIS or React?** Time. The prototype reads validated processed files through a FastAPI layer, which keeps every number traceable; PostGIS is the planned store for spatial queries and the endpoints are already shaped for it. The frontend is plain JavaScript with Leaflet and Plotly; a React/TypeScript version is future work.
**Why is heavy-vehicle data only state level?** No file we have gives district-level heavy-vehicle crashes or traffic counts. We request them (Tamil Nadu Police, Highways Department, MoRTH, IIT Madras CoERS) rather than estimate them.
**Are black spots current?** No. They are 2011-13 records and 2023 survey hotspots; both are labelled, and we recommend verifying against current data before funding.
**What about Mayiladuthurai?** The boundary file predates it, so Nagapattinam and Mayiladuthurai are one map unit; the district tables keep them separate.
**What would you do next?** Official data requests (CoERS reports, highway traffic volumes, district heavy-vehicle records, black-spot coordinates, population); PostGIS; road-segment scoring once coordinates and exposure exist; annual back-testing of the engine against new official figures.

## Final checklist before submitting
- [ ] `python -m pytest backend/tests -q` shows all tests passing
- [ ] Dashboard opens at http://localhost:8000 and all seven pages load (internet needed for map tiles and chart libraries)
- [ ] 8 screenshots saved: each page, plus one district detail
- [ ] `git status` clean of large files; commit and push
- [ ] README opened once to check the quick-start commands work on a fresh terminal
