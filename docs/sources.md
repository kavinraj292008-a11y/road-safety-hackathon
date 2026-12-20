# Data sources

Generated from `data/reference/sources.json`, the same registry the dashboard shows. Categories are never mixed: **A** verified public data, **B** derived indicators, **C** simulated (none used), **Excluded** (supplied but unsuitable).


## A. Verified public data

### S01. District boundaries (district_nwic.kmz)
- Publisher: Survey of India
- Period: boundary version not stated
- Granularity: district polygons (37 Tamil Nadu units)
- Used for: Map, district joins
- Verification: 37 polygons extracted; 2 invalid rings repaired; no empty or duplicate geometries
- Caveats: Predates Mayiladuthurai (2020): Nagapattinam and Mayiladuthurai are combined as one map unit.

### S02. Tamil Nadu district accidents and deaths 2021-2023 (CSV)
- Publisher: Not stated in the file; totals match MoRTH 2021 and the TN Road Accident Analysis 2023 report
- Period: 2021, 2022, 2023
- Granularity: district (38 reported, 37 map units)
- Used for: Module 1, engine burden/severity
- Verification: District rows sum to the file's Total row; 2021 totals equal MoRTH Tables 5.2 and 5.6; 2022-23 totals and 20 district values equal the TN 2023 report
- Caveats: Unexplained 2021-22 jumps for Chengalpattu (+89%), Thiruvallur (+104%), Chennai (-31%); cite the report tables, not the CSV.

### S03. Road Accidents in India 2021, 2023 and 2025
- Publisher: Ministry of Road Transport and Highways (MoRTH)
- Period: calendar 2021, 2023, 2025
- Granularity: state, with victim group x impacting-vehicle tables
- Used for: Validation (2021); Module 3 heavy-vehicle matrix (2025 complete, 2023 partial)
- Verification: Tamil Nadu 2025 sums to 18,503 deaths and India to 184,769, equal to report totals; all 28 matrix rows sum to their totals
- Caveats: State level only. 2023 covers only 5 of 9 victim groups.

### S04. Tamil Nadu Road Accident Analysis 2023 (Final)
- Publisher: Commissionerate of Transport and Road Safety, Tamil Nadu (data credited to SCRB)
- Period: 2022, 2023
- Granularity: state; district tables
- Used for: Vehicle-type table (Module 3); cross-check of district totals
- Verification: Vehicle rows sum to state totals 67,213 accidents and 18,347 deaths (2023)
- Caveats: Each accident is assigned one vehicle category; the report does not define whether it is the vehicle at fault or the vehicle hit.

### S05. Tamil Nadu Road Accident Analysis June 2025 (Provisional)
- Publisher: Commissionerate of Transport and Road Safety, Tamil Nadu
- Period: Jan-Jun 2023, 2024, 2025; hotspots 2023
- Granularity: district and state
- Used for: Recent trend, hotspots and Road Safety Fund, helmet deaths, road type, causes, licence suspensions
- Verification: Every table checked against its own TOTAL row; 38 district names matched; helmet deaths by district sum to the state Table 13 total (803)
- Caveats: Provisional and half-year. Heading of Table I says 31,611 accidents but the TOTAL row says 34,611 (heading typo). Hotspot selection criteria not stated. 2020 licence total is 63 above its parts.

### S06. Additional road accident black spots, Annexure I (Tamilnadu)
- Publisher: MoRTH Office Memorandum, 08 Oct 2015
- Period: fatalities 2011-2013
- Granularity: 100 NH black spots with legacy district, legacy NH number, priority 1-5
- Used for: Module 2, engine hazard locations
- Verification: Codes TN-001..TN-100 contiguous; yearly fatalities sum to totals; 25 spots match the 2011 police list
- Caveats: Historical (13+ years). No coordinates. 2011-13 districts and old NH numbers. The memo's own summary (103 spots) disagrees with its annexure (100).

### S07. 25 Black Spots in Tamil Nadu (Jan-Dec 2011)
- Publisher: Tamil Nadu (file Tamil_Nadu.pdf)
- Period: 2011
- Granularity: 25 locations with causes and suggested treatments
- Used for: Documented causes and treatments for black spots
- Verification: All 25 linked to MoRTH codes; set of 25 fatality values equals the MoRTH 2011 column
- Caveats: Historical. Two rows have no cause or treatment text.

### S08. Additional black spots from 2014 fatalities (Appendix-I Tamilnadu)
- Publisher: MoRTH Office Memorandum, 18 Jan 2016
- Period: 2014
- Granularity: 2 NH spots (TN-101, TN-102)
- Used for: Module 2 evidence
- Verification: Read from the rendered page image (OCR text garbled)
- Caveats: Historical; no coordinates.

### S09. Lok Sabha Unstarred Question 1878: black corridors
- Publisher: MoRTH, answer of 30 Jul 2026
- Period: e-DAR 2023-2025
- Granularity: state counts of National Highway black corridors
- Used for: Context for Module 2
- Verification: 31 state rows sum to the stated total 6,358; Tamil Nadu = 958
- Caveats: Corridors (continuous stretches found with IIT Kanpur AI tools) are not the same unit as point black spots.

### S10. OpenStreetMap extract (southern-zone, Geofabrik)
- Publisher: OpenStreetMap contributors (ODbL 1.0)
- Period: extract timestamp 2026-12-14
- Granularity: features: roads, bridges, junctions, hospitals, clinics, fuel, rest areas, parking
- Used for: Module 4 infrastructure and district indicators
- Verification: All 8 layers passed geometry, duplicate-ID and in-Tamil-Nadu checks; source file hash unchanged
- Caveats: Counts are what is mapped, not what exists. About 3% of hospitals have an emergency tag. Truck-parking tags are almost absent.


## B. Derived indicators

### D01. District priority score, confidence and recommendations (RoadRisk AI engine v0.2)
- Publisher: This project
- Period: uses 2021-2025 inputs above
- Granularity: 37 map units
- Used for: Modules 5 and 6
- Verification: Sensitivity analysis under 7 alternative weightings; every recommendation carries an evidence level, source and confidence
- Caveats: A relative ranking, not a crash-probability model. Weights are stated policy choices. No ML model has been trained.

### D02. District infrastructure indicators
- Publisher: This project, from OpenStreetMap
- Period: 2026-12 extract
- Granularity: 37 map units
- Used for: Module 4 and the engine
- Verification: Script tested on a synthetic fixture against a hand calculation
- Caveats: Straight-line distance to any mapped hospital; not travel time and not trauma capability.


## C. Simulated

### X05. Simulated demonstration data
- Publisher: -
- Period: -
- Granularity: -
- Used for: None
- Verification: -
- Caveats: No simulated data is used anywhere in this prototype.


## Excluded

### X01. Not used: indian_roads_dataset.csv (20,000 rows)
- Publisher: Unknown
- Period: -
- Granularity: -
- Used for: -
- Verification: -
- Caveats: Suspected synthetic; origin unverified.

### X02. Not used: Traffic Accident Dataset Process.csv
- Publisher: Unknown
- Period: -
- Granularity: -
- Used for: -
- Verification: -
- Caveats: Label-encoded with no mapping; decoding would be invented.

### X03. Not used: road_accident_data_by_vehicle_type.csv
- Publisher: Unknown
- Period: -
- Granularity: -
- Used for: -
- Verification: -
- Caveats: Appears to contain Sri Lankan locations.

### X04. Not used: hospital_directory.csv
- Publisher: Government hospital directory
- Period: -
- Granularity: -
- Used for: -
- Verification: -
- Caveats: 2,399 Tamil Nadu rows but no usable coordinates and 99% missing emergency numbers.


## Attribution
Contains data (c) OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
