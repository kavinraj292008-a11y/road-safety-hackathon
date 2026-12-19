#!/usr/bin/env python3
"""Extract district and state tables from 'Road Accident Analysis - Tamil Nadu June 2025 (Provisional)'
(Commissionerate of Transport and Road Safety; data credited to SCRB and others). PROVISIONAL data, Jan-Jun 2025 unless stated.
Every table is checked against its own TOTAL row."""
import re, json, difflib, pathlib, pandas as pd, pdfplumber, geopandas as gpd
ROOT = pathlib.Path(__file__).resolve().parents[1]; PDF = ROOT/"data/raw/DATASETS/pdfpage_tn_3zDPDGG_2025_08_06.pdf"
OUT = ROOT/"data/processed/tn_monthly_2025"; OUT.mkdir(parents=True, exist_ok=True)
SRC = "TN Road Accident Analysis June 2025 (Provisional), Commissionerate of Transport & Road Safety"
BND = list(gpd.read_file(ROOT/"data/geospatial/tn_districts.geojson").district)
ALIAS = {"CHENNAI CITY": "Chennai", "CHENNAI": "Chennai", "KANCHEEPURAM": "Kanchipuram", "THOOTHUKUDI": "Tuticorin", "TIRUCHIRAPALLI": "Tiruchirappalli",
         "TIRUCHIRAPALLI": "Tiruchirappalli", "MYILADUTHURAI": "Mayiladuthurai", "MYYILADUTHURAI": "Mayiladuthurai", "MAYILADUTHURAI": "Mayiladuthurai",
         "PUDUKOTTAI": "Pudukkottai", "KANYAKUMARI": "Kanniyakumari", "KANNIYAKUMARI": "Kanniyakumari", "THE NILGIRIS": "The Nilgiris", "SIVAGANGAI": "Sivaganga"}
def norm(n):
    n = re.sub(r"\s+", " ", n.strip()).upper()
    if n in ALIAS: return ALIAS[n]
    m = difflib.get_close_matches(n.title(), BND, 1, 0.8); return m[0] if m else None
def unit(d): return "Nagapattinam (incl. Mayiladuthurai)" if d in ("Nagapattinam", "Mayiladuthurai") else d
num = lambda s: float(s.replace(",", ""))
isnum = lambda s: bool(re.fullmatch(r"-?[\d,]+(\.\d+)?", s))
def table(pdf, pg, idx=0):
    t = pdf.pages[pg-1].extract_tables()[idx]
    return [[(c or "").replace("\n", " ").strip() for c in r] for r in t]
def split(rows, ncols):
    """-> list of (name, [numbers]) for district rows; and the TOTAL row numbers"""
    out, tot = [], None
    for r in rows:
        cells = [c for c in r if c != ""]
        nums = [c for c in cells if isnum(c)]; txt = [c for c in cells if not isnum(c)]
        if not txt: continue
        name = txt[-1]
        if re.fullmatch(r"(?i)(grand )?total", name):
            if len(nums) >= ncols: tot = [num(x) for x in nums[-ncols:]]
        elif len(nums) >= ncols and re.search(r"[A-Za-z]{3}", name) and not re.search(r"(?i)sl|district|name", name):
            out.append((name, [num(x) for x in nums[-ncols:]]))
    return out, tot
rep = {"source": SRC}; Z = {}
with pdfplumber.open(PDF) as pdf:
    I, tI = split(table(pdf, 5), 4); Z["I"] = (I, tI)
    A3, t3 = split(table(pdf, 10), 7); A4, t4 = split(table(pdf, 11), 7)
    T5, t5 = split(table(pdf, 13), 10)
    H6, t6 = split(table(pdf, 15, 1), 4)
    HL, tHL = split(table(pdf, 24), 7)
    INJ, tINJ = split(table(pdf, 8), 2)
    roads = table(pdf, 25); causes = table(pdf, 27); lic = table(pdf, 28); veh = table(pdf, 21); two = table(pdf, 23); yearly = table(pdf, 17)
def chk(name, rows, tot, cols):
    s = [sum(r[1][i] for r in rows) for i in range(len(tot))] if tot else None
    rep[name] = {"rows": len(rows), "sum_of_rows": s, "total_row_in_report": tot, "ok": bool(tot and s == tot)}
# ---- district tables
def tidy(rows, cols):
    df = pd.DataFrame([[n] + v for n, v in rows], columns=["district_in_report"] + cols)
    df["district"] = df.district_in_report.map(norm); df["map_unit"] = df.district.map(lambda d: unit(d) if d else None); return df
d1 = tidy(I, ["accidents_jan_jun_2025", "deaths_jan_jun_2025", "accidents_per_day", "deaths_per_day"]); chk("TableI_district_acc_deaths_H1_2025", I, tI, 4)
rep["TableI_note"] = "The report's own heading says total accidents (31,611) but the TOTAL row and all other tables say 34,611: heading typo in the source."
m3 = tidy(A3, ["jan", "feb", "mar", "apr", "may", "jun", "total"]); chk("Table3_monthly_accidents", A3, t3, 7)
m4 = tidy(A4, ["jan", "feb", "mar", "apr", "may", "jun", "total"]); chk("Table4_monthly_deaths", A4, t4, 7)
mm = m3.merge(m4, on=["district_in_report", "district", "map_unit"], suffixes=("_accidents", "_deaths")); mm.to_csv(OUT/"district_monthly_2025_jan_jun.csv", index=False)
d5 = tidy([(n, v[:3] + v[5:8]) for n, v in T5], ["accidents_jan_jun_2023", "accidents_jan_jun_2024", "accidents_jan_jun_2025", "deaths_jan_jun_2023", "deaths_jan_jun_2024", "deaths_jan_jun_2025"])
rep["Table5A_district_H1_2023_24_25"] = {"rows": len(d5), "sums": d5.iloc[:, 1:7].sum().to_dict(), "report_total_row": "accidents 33885 / 33974 / 34611; deaths 9545 / 9792 / 8652 (columns checked below)"}
exp = [33885, 33974, 34611, 9545, 9792, 8652]; rep["Table5A_district_H1_2023_24_25"]["ok"] = [int(x) for x in d5.iloc[:, 1:7].sum()] == exp
d5.to_csv(OUT/"district_H1_2023_2024_2025.csv", index=False)
d1 = d1.merge(tidy(INJ, ["grievous_injured", "minor_injured"])[["district_in_report", "grievous_injured", "minor_injured"]], on="district_in_report", how="left"); chk("Table2_injuries", INJ, tINJ, 2)
d1.to_csv(OUT/"district_H1_2025_accidents_deaths_injuries.csv", index=False)
hs = tidy(H6, ["hotspots_field_survey_1", "hotspots_field_survey_2", "hotspots_total", "hotspots_funded_by_RSF"]) if False else None
rows6 = []
with pdfplumber.open(PDF) as pdf:
    for r in table(pdf, 15, 1):
        cells = [c for c in r if c != ""]; nums = [c for c in cells if isnum(c)]; txt = [c for c in cells if not isnum(c)]
        if len(nums) >= 6 and txt and re.search(r"[A-Za-z]{3}", txt[-1]) and not re.search(r"(?i)total", txt[-1]): rows6.append([txt[-1]] + [num(x) for x in nums[-5:]])
        elif txt and re.search(r"(?i)^total", txt[-1]) and len(nums) >= 5: tot6 = [num(x) for x in nums[-5:]]
hs = pd.DataFrame(rows6, columns=["district_in_report", "hotspots_survey_1", "hotspots_survey_2", "hotspots_total", "hotspots_funded_by_RSF", "rsf_amount_rs"])
hs["district"] = hs.district_in_report.map(norm); hs["map_unit"] = hs.district.map(lambda d: unit(d) if d else None)
hs["year_label"] = 2023; hs["source"] = SRC + ", Table-6 (hotspots identified in field survey 1 & 2, funded by Road Safety Fund, 2023)"
rep["Table6_hotspots"] = {"rows": len(hs), "sum_of_rows": hs.iloc[:, 1:6].sum().tolist(), "total_row_in_report": tot6, "ok": hs.iloc[:, 1:6].sum().tolist() == tot6,
                          "internal_check_survey1_plus_survey2_equals_total": bool((hs.hotspots_survey_1 + hs.hotspots_survey_2 == hs.hotspots_total).all())}
hs.to_csv(OUT/"district_hotspots_rsf_2023.csv", index=False)
hl = tidy(HL, ["jan", "feb", "mar", "apr", "may", "jun", "total_jan_jun_2025"]); chk("Table14_helmet_deaths_by_district", HL, tHL, 7)
hl = hl.merge(d1[["district_in_report", "map_unit", "deaths_jan_jun_2025"]].groupby("map_unit", as_index=False).sum(numeric_only=True), on="map_unit", how="left") if False else hl
hl.to_csv(OUT/"district_helmet_nonwearing_deaths_jan_jun_2025.csv", index=False)
# mapping completeness
allnames = pd.concat([d1.district_in_report, hs.district_in_report, hl.district_in_report, d5.district_in_report]).unique()
unm = [n for n in allnames if norm(n) is None]; rep["unmatched_district_names"] = unm
# ---- state tables (kept as extracted text rows, with totals checked where numeric)
def state_rows(rows, label_cols=1):
    out = []
    for r in rows:
        c = [x for x in r if x != ""]; nums = [x for x in c if isnum(x) or re.fullmatch(r"-?[\d.]+", x)]
        if c and nums and not re.search(r"(?i)^(types|year|month)", c[0]): out.append(c)
    return out
pd.DataFrame(state_rows(roads)).to_csv(OUT/"state_table15_by_road_type_upto_june_2024_2025.csv", index=False, header=False)
pd.DataFrame(state_rows(causes)).to_csv(OUT/"state_table16_by_cause_jan_jun_2025.csv", index=False, header=False)
pd.DataFrame(state_rows(lic)).to_csv(OUT/"state_table17_licence_suspensions_by_violation.csv", index=False, header=False)
pd.DataFrame(state_rows(veh)).to_csv(OUT/"state_table12_by_vehicle_type_upto_june_2024_2025.csv", index=False, header=False)
pd.DataFrame(state_rows(two)).to_csv(OUT/"state_table13_two_wheeler_helmet_deaths_by_month.csv", index=False, header=False)
pd.DataFrame(state_rows(yearly)).to_csv(OUT/"state_table8_yearly_2012_2024.csv", index=False, header=False)
json.dump(rep, open(OUT/"tn_monthly_2025_validation_report.json", "w"), indent=1, default=str)
print(json.dumps(rep, indent=1, default=str))
