#!/usr/bin/env python3
"""RoadRisk AI - Module 3: heavy-vehicle (truck/lorry, bus) statistics for Tamil Nadu - STATE LEVEL ONLY.
No district-level heavy-vehicle data exist in the supplied files, so none is created.
Sources (data/raw/DATASETS):
  S. TN Road Accident Analysis 2023 (F), Table-12, PDF p.19 (source named in report: SCRB): accidents + deaths by type of vehicle, 2022 & 2023
  M25. MoRTH Road Accidents in India 2025, Annexure 29(a)-(i): persons killed by victim group x type of impacting vehicle, calendar 2025
  M23. MoRTH Road Accidents in India 2023, Annexure 29(a)-(e): same, 2023 (only 5 victim groups tabulated)
Definitions differ between sources; they are kept apart and labelled. Category: VERIFIED PUBLIC DATA + DERIVED INDICATORS (formulas in columns)."""
import re, json, glob, pathlib, pandas as pd, pdfplumber
ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT/"data/raw/DATASETS"; OUT = ROOT/"data/processed/heavy_vehicles"; OUT.mkdir(parents=True, exist_ok=True)
num = lambda s: int(s.replace(",", ""))
IMPACT = ["Bicycles","Two wheelers","Auto rickshaws","Cars/Taxis/Vans/LMV","Trucks/Lorries","Buses","Other non-motorised","Others"]
report = {}

# ---------- S. SCRB table via TN 2023 report ----------
with pdfplumber.open(RAW/"pdfpage_en_4LPhMMh_2024_05_29.pdf") as pdf:
    tb = pdf.pages[18].extract_tables()[0]
rows = [[(c or "").replace("\n", " ").strip() for c in r] for r in tb]
data, pend = [], ""
for r in rows:
    vals = [c for c in r if re.fullmatch(r"-?[\d,]+(\.\d+)?", c)]
    label = " ".join(c for c in r if c and not re.fullmatch(r"-?[\d,]+(\.\d+)?", c))
    if len(vals) >= 6:
        data.append((label.strip(), [float(v.replace(",", "")) for v in vals[:6]]))
# values order in the table row: acc22, acc23, %chg, deaths22, deaths23, %chg  (6 numeric cells)
recs = []
for lab, v in data:
    key = ("Bus - Government" if "GOVT" in lab.upper() else "Bus - Private" if "PRIVATE" in lab.upper() else
           "Truck / Lorry" if lab.upper().startswith("TRUCK") else "Car / Jeep / Taxi / Van / Tempo / LMV" if lab.upper().startswith("CAR") else
           "Two wheelers" if lab.upper().startswith("TWO") else "Auto rickshaw / Three wheelers" if lab.upper().startswith("AUTO") else
           "Others" if lab.upper().startswith("OTHER") else "TOTAL" if lab.upper().startswith("TOTAL") else lab)
    recs.append({"vehicle_type": key, "accidents_2022": int(v[0]), "accidents_2023": int(v[1]), "accidents_change_pct_reported": v[2],
                 "deaths_2022": int(v[3]), "deaths_2023": int(v[4]), "deaths_change_pct_reported": v[5]})
S = pd.DataFrame(recs)
body = S[S.vehicle_type != "TOTAL"]; tot = S[S.vehicle_type == "TOTAL"].iloc[0]
report["S_scrb_table12"] = {"rows_found": len(S), "categories": S.vehicle_type.tolist(),
    "sum_equals_total": {c: bool(body[c].sum() == tot[c]) for c in ["accidents_2022","accidents_2023","deaths_2022","deaths_2023"]},
    "totals_equal_district_file": {"accidents_2022": int(tot.accidents_2022) == 64105, "accidents_2023": int(tot.accidents_2023) == 67213,
                                    "deaths_2022": int(tot.deaths_2022) == 17884, "deaths_2023": int(tot.deaths_2023) == 18347}}
L = []
for _, r in S.iterrows():
    for y in (2022, 2023):
        a, d = int(r[f"accidents_{y}"]), int(r[f"deaths_{y}"])
        L.append({"vehicle_type": r.vehicle_type, "year": y, "accidents": a, "deaths": d,
                  "share_of_accidents_pct": round(a/int(tot[f"accidents_{y}"])*100, 2), "share_of_deaths_pct": round(d/int(tot[f"deaths_{y}"])*100, 2),
                  "deaths_per_100_accidents": round(d/a*100, 2)})
L = pd.DataFrame(L)
for c, nm in [("accidents", "accidents_change_pct_recomputed"), ("deaths", "deaths_change_pct_recomputed")]:
    p = L.pivot(index="vehicle_type", columns="year", values=c); ch = ((p[2023]/p[2022]-1)*100).round(2)
    L[nm] = L.vehicle_type.map(ch).where(L.year == 2023)
L["geography"] = "Tamil Nadu (state total)"; L["granularity"] = "state"
L["source"] = "TN Road Accident Analysis 2023 (F), Table-12, PDF p.19 (report credits SCRB)"
L["definition_note"] = "Each accident appears under one vehicle category; the report does not say whether this is the vehicle at fault or the vehicle impacted. 'LMV' in the table vs 'HMV' in the report text is an unresolved inconsistency."
L.to_csv(OUT/"tn_accidents_deaths_by_vehicle_type_2022_2023.csv", index=False)
chg = S.set_index("vehicle_type")
report["S_reported_vs_recomputed_pct_max_abs_diff"] = round(float(max(
    abs(chg.loc[k, "accidents_change_pct_reported"] - (chg.loc[k, "accidents_2023"]/chg.loc[k, "accidents_2022"]-1)*100) for k in chg.index)), 2)

# ---------- M. MoRTH victim-group x impacting-vehicle matrices ----------
def read_tables(pdf_path, pages):
    out = {}
    with pdfplumber.open(pdf_path) as pdf:
        for pg in pages:
            p = pdf.pages[pg-1]
            for tb in sorted(p.find_tables(), key=lambda t: t.bbox[0]):
                rows = [[(c or "").replace("\n", " ").strip() for c in r] for r in tb.extract()]
                tn = [r for r in rows if any(c == "Tamil Nadu" for c in r)]; tot = [r for r in rows if any(c == "Total" for c in r) and sum(bool(re.fullmatch(r"[\d,]+", c)) for c in r) >= 9]
                if tn: out.setdefault(pg, []).append((tn[0], tot[0] if tot else None))
    return out
def nums9(row):
    v = [num(c) for c in row if re.fullmatch(r"[\d,]+", c)]
    v = v[1:] if len(v) == 10 else v                      # drop the S.No cell ('23') if it was numeric
    return v
def build(pdf_name, spec, year, label):
    t = read_tables(RAW/pdf_name, sorted({x[0] for x in spec}))
    rows, checks = [], []
    for pg, idx, victim in spec:
        tn, tot = t[pg][idx]
        for geo, r in (("Tamil Nadu", tn), ("India (all States/UTs)", tot)):
            if r is None: continue
            v = [num(c) for c in r[2:] if re.fullmatch(r"[\d,]+", c)] if geo == "Tamil Nadu" else [num(c) for c in r if re.fullmatch(r"[\d,]+", c)]
            assert len(v) == 9, (pg, victim, geo, r)
            checks.append({"victim_group": victim, "geography": geo, "row_sums_to_total": sum(v[:8]) == v[8]})
            for k, n in zip(IMPACT, v[:8]):
                rows.append({"year": year, "victim_group": victim, "impacting_vehicle": k, "deaths": n, "geography": geo, "coverage": label,
                             "source": f"{pdf_name} p.{pg}", "granularity": "state"})
    return pd.DataFrame(rows), checks
V25 = ["Pedestrians","Bicycle riders","Two-wheeler riders/pillions","Auto-rickshaw occupants","Car/Jeep/Taxi occupants","Truck/Lorry occupants","Bus occupants","Other non-motorised","Others"]
spec25 = [(212,0,V25[0]),(214,0,V25[1]),(214,1,V25[2]),(216,0,V25[3]),(216,1,V25[4]),(218,0,V25[5]),(218,1,V25[6]),(220,0,V25[7]),(220,1,V25[8])]
M25, c25 = build("Road Accidents in India 2025.pdf", spec25, 2025, "complete (9 victim groups)")
spec23 = [(206,0,V25[0]),(207,0,V25[1]),(208,0,V25[2]),(209,0,V25[4]),(210,0,V25[5])]
M23, c23 = build("Road-Accident-in-India-2023-Publications (1).pdf", spec23, 2023, "PARTIAL (5 victim groups only; auto, bus, other non-motorised, others not tabulated)")
M = pd.concat([M25, M23], ignore_index=True); M.to_csv(OUT/"deaths_by_victim_group_and_impacting_vehicle.csv", index=False)
report["M_row_sum_checks"] = {"2025_all_rows_ok": all(c["row_sums_to_total"] for c in c25), "2023_all_rows_ok": all(c["row_sums_to_total"] for c in c23), "rows_2025": len(c25), "rows_2023": len(c23)}
tn25 = M25[M25.geography == "Tamil Nadu"]; in25 = M25[M25.geography != "Tamil Nadu"]
report["M25_total_deaths"] = {"tamil_nadu_sum_of_9_groups": int(tn25.deaths.sum()), "tamil_nadu_total_in_report_annexure_29_concld": 18503, "india_sum": int(in25.deaths.sum()), "india_total_in_report_text": 184769}
# ---------- derived heavy-vehicle indicators ----------
S_ = []
def ind(geo, df, year, total_deaths, note):
    tr = int(df[df.impacting_vehicle == "Trucks/Lorries"].deaths.sum()); bs = int(df[df.impacting_vehicle == "Buses"].deaths.sum())
    vt = int(df[df.victim_group == "Truck/Lorry occupants"].deaths.sum()); vb = int(df[df.victim_group == "Bus occupants"].deaths.sum())
    for veh, nm in [("Trucks/Lorries", "truck_lorry"), ("Buses", "bus")]:
        sub = df[df.impacting_vehicle == veh]; allv = int(sub.deaths.sum())
        vru = int(sub[sub.victim_group.isin(["Pedestrians", "Bicycle riders", "Two-wheeler riders/pillions"])].deaths.sum())
        S_.append({"year": year, "geography": geo, "indicator": f"share_of_{nm}_impact_deaths_that_were_pedestrians_cyclists_two_wheeler_riders",
                   "value": vru, "share_of_all_deaths_pct": round(vru/allv*100, 2), "total_deaths_used": allv, "coverage_note": "value = those deaths; percentage is of deaths with this vehicle as impacting vehicle"})
    for k, v in [("deaths_where_truck_lorry_was_impacting_vehicle", tr), ("deaths_where_bus_was_impacting_vehicle", bs), ("truck_lorry_occupants_killed", vt), ("bus_occupants_killed", vb)]:
        S_.append({"year": year, "geography": geo, "indicator": k, "value": v, "share_of_all_deaths_pct": round(v/total_deaths*100, 2), "total_deaths_used": total_deaths, "coverage_note": note})
ind("Tamil Nadu", tn25, 2025, int(tn25.deaths.sum()), "complete 9 victim groups; formula = sum over victim groups of the Trucks/Lorries (or Buses) column")
ind("India (all States/UTs)", in25, 2025, int(in25.deaths.sum()), "complete 9 victim groups")
tn23 = M23[M23.geography == "Tamil Nadu"]   # 2023 is partial (5 victim groups): kept in the matrix CSV only, not turned into indicators
H = pd.DataFrame(S_); H.to_csv(OUT/"tn_heavy_vehicle_indicators.csv", index=False)
report["observation_2023_truck_column_equals_scrb"] = {"morth_2023_truck_impacting_sum_5_groups": int(tn23[tn23.impacting_vehicle == "Trucks/Lorries"].deaths.sum()), "scrb_2023_truck_lorry_deaths": 2703}
json.dump(report, open(OUT/"heavy_vehicle_validation_report.json", "w"), indent=2, default=str)
print(json.dumps(report, indent=1, default=str)); print(); print(H.to_string(index=False)); print(); print(L[L.year == 2023][["vehicle_type","accidents","deaths","share_of_deaths_pct","deaths_per_100_accidents","deaths_change_pct_recomputed"]].to_string(index=False))
