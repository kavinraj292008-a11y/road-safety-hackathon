# Data dictionary

Generated from the actual files in `data/processed/` (headers and row counts are read, not typed). Column notes are written where the meaning is not obvious.


## accidents/district_crosscheck_vs_report.csv
- Rows: 20
- Purpose: (see docs/methodology.md)
- Columns: `district`, `metric`, `report`, `csv`, `match`


## accidents/district_name_crosswalk.csv
- Rows: 38
- Purpose: (see docs/methodology.md)
- Columns: `district_csv`, `district`, `boundary_name`, `dtcode`, `status`


## accidents/tn_district_accidents_comparable.csv
- Rows: 111
- Purpose: 37 map units x 2021-2023 (Nagapattinam + Mayiladuthurai combined).
- Columns: `district`, `dtcode`, `year`, `accidents`, `deaths`, `deaths_per_100_accidents`, `share_of_state_accidents_pct`, `share_of_state_deaths_pct`, `accidents_yoy_pct`, `deaths_yoy_pct`, `rate_rank_in_year`, `accidents_rank_in_year`, `data_note`
- Notes: deaths_per_100_accidents = deaths / accidents x 100. *_yoy_pct: change vs previous year. data_note flags the combined unit.


## accidents/tn_district_accidents_reported.csv
- Rows: 114
- Purpose: (see docs/methodology.md)
- Columns: `district`, `dtcode`, `year`, `accidents`, `deaths`, `deaths_per_100_accidents`, `share_of_state_accidents_pct`, `share_of_state_deaths_pct`, `accidents_yoy_pct`, `deaths_yoy_pct`, `rate_rank_in_year`, `accidents_rank_in_year`, `data_note`


## blackspots/blackspots_nh_additional_2014.csv
- Rows: 2
- Purpose: (see docs/methodology.md)
- Columns: `black_spot_code`, `location_text`, `nh_no_legacy`, `district_as_in_source`, `district_boundary_name`, `fatalities_2014`, `priority_note`, `source`, `reporting_year`, `later_split_district`, `status`


## blackspots/blackspots_nh_morth_2015_annexure.csv
- Rows: 100
- Purpose: (see docs/methodology.md)
- Columns: `black_spot_code`, `location_text`, `nh_no_legacy`, `district_as_in_source`, `district_boundary_name`, `city_police_unit`, `fatalities_2011`, `fatalities_2012`, `fatalities_2013`, `total_fatalities`, `priority_tier`, `in_2011_police_list`, `source_pdf_page`, `source`, `reporting_years`, `status`, `cleaning_note`, `later_split_district`, `current_district_ambiguous`


## blackspots/blackspots_tn_2011_police_list.csv
- Rows: 25
- Purpose: (see docs/methodology.md)
- Columns: `sl_no`, `district_as_in_source`, `district_boundary_name`, `police_jurisdiction`, `location_and_chainage_text`, `nh_no_legacy`, `fatalities_2011`, `reasons_reported`, `treatment_suggested`, `source_pdf_page`, `source`, `reporting_year`, `status`, `linked_morth_code`, `link_method`


## blackspots/nh_black_corridors_by_state_2026.csv
- Rows: 31
- Purpose: (see docs/methodology.md)
- Columns: `state_ut`, `black_corridors`, `reporting_period`, `source`, `note`


## heavy_vehicles/deaths_by_victim_group_and_impacting_vehicle.csv
- Rows: 224
- Purpose: MoRTH matrices: deaths by victim group x impacting vehicle, Tamil Nadu and India.
- Columns: `year`, `victim_group`, `impacting_vehicle`, `deaths`, `geography`, `coverage`, `source`, `granularity`
- Notes: 2025 complete (9 victim groups); 2023 partial (5 groups): do not compare.


## heavy_vehicles/tn_accidents_deaths_by_vehicle_type_2022_2023.csv
- Rows: 16
- Purpose: State accidents and deaths by vehicle category (SCRB via TN report).
- Columns: `vehicle_type`, `year`, `accidents`, `deaths`, `share_of_accidents_pct`, `share_of_deaths_pct`, `deaths_per_100_accidents`, `accidents_change_pct_recomputed`, `deaths_change_pct_recomputed`, `geography`, `granularity`, `source`, `definition_note`
- Notes: Each accident has one category. Shares are of the state total for that year.


## heavy_vehicles/tn_heavy_vehicle_indicators.csv
- Rows: 12
- Purpose: Derived heavy-vehicle indicators, 2025.
- Columns: `year`, `geography`, `indicator`, `value`, `share_of_all_deaths_pct`, `total_deaths_used`, `coverage_note`
- Notes: Formulas: sum over victim groups of the Trucks/Lorries (or Buses) column; share of all deaths.


## infrastructure/district_infrastructure_indicators.csv
- Rows: 37
- Purpose: OSM-derived indicators per map unit.
- Columns: `district`, `area_km2`, `major_road_km`, `secondary_road_km`, `major_road_km_per_100km2`, `hospitals_mapped`, `hospitals_emergency_tagged`, `pct_major_road_gt10km_from_hospital`, `pct_major_road_gt20km_from_hospital`, `clinics_mapped`, `fuel_stations_mapped`, `rest_areas_mapped`, `junction_features_mapped`, `bridge_segments_mapped`, `parking_hgv_tagged`, `note`
- Notes: pct_major_road_gt10km_from_hospital: share of motorway/trunk/primary length whose midpoint is >10 km (straight line) from any mapped hospital. Counts are what is mapped in OSM, not what exists.


## risk_engine/blackspot_priority.csv
- Rows: 100
- Purpose: 100 MoRTH-listed NH black spots with the engine view.
- Columns: `black_spot_code`, `location_text`, `nh_no_legacy`, `district_2013`, `total_fatalities_2011_13`, `morth_priority_tier`, `years_with_fatalities`, `persistent_multi_year`, `current_district_ambiguous`, `documented_causes`, `documented_treatments`, `evidence_level`, `suggested_categories`, `category_basis`, `confidence`, `status`, `engine_rank`
- Notes: total_fatalities_2011_13: sum of 2011, 2012, 2013 fatalities. morth_priority_tier: 1 (highest) to 5, as published. district_2013: district as in 2013 (some later split). documented_causes / documented_treatments: text from the 2011 police list where linked. category_basis: which keywords matched. engine_rank: tier, then fatalities, then multi-year persistence.


## risk_engine/district_priority.csv
- Rows: 37
- Purpose: One row per map unit: engine v0.2 score, rank, rank range, confidence, evidence columns and percentile scores (*_pctl).
- Columns: `district`, `priority_rank`, `priority_score`, `priority_band`, `rank_min`, `rank_max`, `confidence_level`, `confidence_score`, `dimensions_used`, `mean_annual_deaths`, `accidents_pooled`, `deaths_pooled`, `rate_per_100`, `rate_ci_low`, `rate_ci_high`, `severity_vs_state`, `trend_recent_pct`, `trend_pct_deaths_2021_2023`, `reporting_break_years`, `blackspot_count`, `blackspot_fatalities_group`, `blackspot_fatalities_2011_13`, `blackspot_allocated`, `blackspot_attribution_ambiguous`, `hotspots_total`, `hotspots_funded`, `helmet_deaths_h1_2025`, `helmet_share_pct`, `legacy_group`, `access_gap_pct`, `major_road_km_per_100km2`, `fatality_burden_pctl`, `severity_rate_pctl`, `hazard_locations_pctl`, `trend_pctl`, `emergency_access_gap_pctl`, `confidence_notes`
- Notes: priority_score: weighted average of dimension percentiles (0-100, relative). rank_min/rank_max: best/worst rank across 7 alternative weightings. rate_per_100: deaths per 100 accidents, pooled 2021-23. severity_vs_state: whether the 95% interval excludes the state rate. trend_recent_pct: % change in deaths Jan-Jun 2025 vs Jan-Jun 2023 (provisional). blackspot_fatalities_2011_13: fatalities used in the score (shared pro rata when the legacy district was split); blackspot_fatalities_group: the legacy district total. access_gap_pct: % of major-road length >10 km from any mapped hospital.


## tn_monthly_2025/district_H1_2023_2024_2025.csv
- Rows: 38
- Purpose: Jan-Jun accidents and deaths by district, three years (2025 provisional).
- Columns: `district_in_report`, `accidents_jan_jun_2023`, `accidents_jan_jun_2024`, `accidents_jan_jun_2025`, `deaths_jan_jun_2023`, `deaths_jan_jun_2024`, `deaths_jan_jun_2025`, `district`, `map_unit`
- Notes: district_in_report is the name as printed; map_unit is the engine unit.


## tn_monthly_2025/district_H1_2025_accidents_deaths_injuries.csv
- Rows: 38
- Purpose: (see docs/methodology.md)
- Columns: `district_in_report`, `accidents_jan_jun_2025`, `deaths_jan_jun_2025`, `accidents_per_day`, `deaths_per_day`, `district`, `map_unit`, `grievous_injured`, `minor_injured`


## tn_monthly_2025/district_helmet_nonwearing_deaths_jan_jun_2025.csv
- Rows: 38
- Purpose: Deaths attributed to non-wearing of helmets, by month and district, Jan-Jun 2025 (provisional).
- Columns: `district_in_report`, `jan`, `feb`, `mar`, `apr`, `may`, `jun`, `total_jan_jun_2025`, `district`, `map_unit`


## tn_monthly_2025/district_hotspots_rsf_2023.csv
- Rows: 38
- Purpose: Hotspots from 2023 field surveys and Road Safety Fund funding, by district.
- Columns: `district_in_report`, `hotspots_survey_1`, `hotspots_survey_2`, `hotspots_total`, `hotspots_funded_by_RSF`, `rsf_amount_rs`, `district`, `map_unit`, `year_label`, `source`
- Notes: hotspots_funded_by_RSF: hotspots funded; rsf_amount_rs: rupees. Selection criteria are not stated in the source.


## tn_monthly_2025/district_monthly_2025_jan_jun.csv
- Rows: 38
- Purpose: (see docs/methodology.md)
- Columns: `district_in_report`, `jan_accidents`, `feb_accidents`, `mar_accidents`, `apr_accidents`, `may_accidents`, `jun_accidents`, `total_accidents`, `district`, `map_unit`, `jan_deaths`, `feb_deaths`, `mar_deaths`, `apr_deaths`, `may_deaths`, `jun_deaths`, `total_deaths`


## tn_monthly_2025/state_table12_by_vehicle_type_upto_june_2024_2025.csv
- Rows: 8
- Purpose: (see docs/methodology.md)
- Columns: `vehicle_type`, `accidents_upto_jun_2024_p`, `accidents_upto_jun_2025_p`, `accidents_change_pct`, `accidents_share_pct`, `deaths_upto_jun_2024_p`, `deaths_upto_jun_2025_p`, `deaths_change_pct`, `deaths_share_pct`


## tn_monthly_2025/state_table13_two_wheeler_helmet_deaths_by_month.csv
- Rows: 13
- Purpose: (see docs/methodology.md)
- Columns: `month`, `tw_deaths_2023`, `tw_deaths_2024_p`, `tw_deaths_2025_p`, `helmet_deaths_2023`, `helmet_deaths_2024_p`, `helmet_deaths_2025_p`


## tn_monthly_2025/state_table15_by_road_type_upto_june_2024_2025.csv
- Rows: 7
- Purpose: (see docs/methodology.md)
- Columns: `road_type`, `accidents_upto_jun_2024_p`, `accidents_upto_jun_2025_p`, `accidents_change_pct`, `accidents_share_pct`, `deaths_upto_jun_2024_p`, `deaths_upto_jun_2025_p`, `deaths_change_pct`, `deaths_share_pct`


## tn_monthly_2025/state_table16_by_cause_jan_jun_2025.csv
- Rows: 10
- Purpose: (see docs/methodology.md)
- Columns: `cause`, `fatal_accidents`, `persons_killed`, `grievous_accidents`, `persons_grievously_injured`, `minor_accidents`, `persons_minor_injured`, `non_injury_accidents`, `total_accidents`


## tn_monthly_2025/state_table17_licence_suspensions_by_violation.csv
- Rows: 9
- Purpose: (see docs/methodology.md)
- Columns: `year`, `over_speed`, `overload_goods_carriage`, `carrying_persons_goods_carriage`, `mobile_phone_use`, `drunken_driving`, `red_light_jumping`, `total`


## tn_monthly_2025/state_table8_yearly_2012_2024.csv
- Rows: 13
- Purpose: (see docs/methodology.md)
- Columns: `year`, `vehicles_registered_31_dec`, `total_accidents`, `fatal_accidents`, `fatalities`, `fatalities_pct_change`, `fatalities_per_10000_vehicles`


## data/processed/osm/ (not committed; produced by scripts/process_osm.py)
Eight GeoJSON layers `tn_<layer>.geojson` (roads, bridges, junctions, hospitals, clinics, fuel, rest_areas, parking) with columns `osm_id` (e.g. w123 way, a246 area, n5 node), selected OSM tags, `district`, `dtcode`, `in_tn` (true = inside Tamil Nadu; use only these for analysis) and an ODbL attribution.
