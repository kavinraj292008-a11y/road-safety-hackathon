#!/usr/bin/env python3
"""RoadRisk AI - Module 1: clean the Tamil Nadu district accident table (2021-2023).

Input : data/raw/DATASETS/d23e7ba9-...(1).csv  (district accidents + deaths per year)
        data/geospatial/tn_districts.geojson   (37 Survey of India district polygons)
        data/raw/DATASETS/MoRTH 2021 PDF + TN 2023 road accident analysis PDF (cross-checks only)
Output: data/processed/accidents/
          tn_district_accidents_reported.csv     38 districts exactly as reported
          tn_district_accidents_comparable.csv   37 units matching the map polygons (Nagapattinam + Mayiladuthurai combined)
          district_name_crosswalk.csv
          district_validation_report.json / .md
Category: VERIFIED PUBLIC DATA (counts) + DERIVED INDICATORS (rates). The CSV does not name its publisher: confirm before citing."""
import json, pathlib, re, pandas as pd, geopandas as gpd, numpy as np
ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT/"data/raw/DATASETS"; OUT = ROOT/"data/processed/accidents"; OUT.mkdir(parents=True, exist_ok=True)
SRC = next(RAW.glob("d23e7ba9*.csv")); YEARS = [2021, 2022, 2023]
# CSV spelling -> boundary-file spelling (only where they differ)
ALIAS = {"CHENNAI CITY":"Chennai", "KANCHEEPURAM":"Kanchipuram", "THOOTHUKUDI":"Tuticorin",
         "TIRUCHIRAPALLI":"Tiruchirappalli", "SIVAGANGAI":"Sivaganga", "MYILADUTHURAI":"Mayiladuthurai"}
report = {"source_file": SRC.name, "publisher_in_file": "not stated - confirm before citing"}

raw = pd.read_csv(SRC)
total = raw[raw["District"].str.strip().str.lower() == "total"].iloc[0]
d = raw[raw["District"].str.strip().str.lower() != "total"].copy()
d["district_csv"] = d["District"].str.strip()
bnd = gpd.read_file(ROOT/"data/geospatial/tn_districts.geojson")[["district","dtcode"]]
low = {b.lower(): (b, c) for b, c in zip(bnd.district, bnd.dtcode)}
def match(n):
    t = ALIAS.get(n.upper(), n.title() if n.upper() != "THE NILGIRIS" else "The Nilgiris")
    return t, low.get(t.lower(), (None, None))
m = d["district_csv"].apply(match)
d["district"] = [x[0] for x in m]; d["boundary_name"] = [x[1][0] for x in m]; d["dtcode"] = [x[1][1] for x in m]
cross = d[["district_csv","district","boundary_name","dtcode"]].copy()
cross["status"] = np.where(cross.boundary_name.isna(), "NO POLYGON (district created after boundary file)", "matched")
cross.to_csv(OUT/"district_name_crosswalk.csv", index=False)
report["csv_districts"] = len(d); report["boundary_districts"] = len(bnd)
report["csv_without_polygon"] = cross.loc[cross.boundary_name.isna(), "district_csv"].tolist()
report["polygons_without_csv_row"] = sorted(set(bnd.district) - set(d.boundary_name.dropna()))

# long table, as reported
rows = []
for _, r in d.iterrows():
    for y in YEARS:
        a, k = r[f"Total Accidents {y}"], r[f"Total Deaths {y}"]
        rows.append({"district": r.district, "dtcode": r.dtcode, "year": y, "accidents": a, "deaths": k})
L = pd.DataFrame(rows)
def enrich(df):
    df = df.copy()
    df["deaths_per_100_accidents"] = np.where(df.accidents > 0, (df.deaths / df.accidents * 100).round(2), np.nan)
    st = df.groupby("year")[["accidents","deaths"]].transform("sum")
    df["share_of_state_accidents_pct"] = (df.accidents / st.accidents * 100).round(2)
    df["share_of_state_deaths_pct"] = (df.deaths / st.deaths * 100).round(2)
    df = df.sort_values(["district","year"])
    for c in ["accidents","deaths"]:
        df[f"{c}_yoy_pct"] = (df.groupby("district")[c].pct_change(fill_method=None) * 100).round(1)
    df["rate_rank_in_year"] = df.groupby("year").deaths_per_100_accidents.rank(ascending=False, method="min")
    df["accidents_rank_in_year"] = df.groupby("year").accidents.rank(ascending=False, method="min")
    return df
rep = enrich(L); rep["data_note"] = np.where(rep.accidents.isna(), "not reported (district did not exist before 2022)", "")
rep.to_csv(OUT/"tn_district_accidents_reported.csv", index=False)

# comparable table: 37 map units. Mayiladuthurai was carved out of Nagapattinam; combine so 2021-2023 are like for like.
C = L.copy()
mm = C.district.isin(["Nagapattinam","Mayiladuthurai"])
comb = C[mm].groupby("year", as_index=False)[["accidents","deaths"]].sum(min_count=1)
comb["district"] = "Nagapattinam (incl. Mayiladuthurai)"; comb["dtcode"] = bnd.loc[bnd.district == "Nagapattinam", "dtcode"].iloc[0]
C = pd.concat([C[~mm], comb], ignore_index=True)
cmp_ = enrich(C); cmp_["data_note"] = np.where(cmp_.district.str.contains("incl. Mayil"),
    "Nagapattinam + Mayiladuthurai combined: 2021 figure is the undivided district", "")
cmp_.to_csv(OUT/"tn_district_accidents_comparable.csv", index=False)
report["comparable_units"] = int(cmp_.district.nunique())

# validation 1: do district rows add up to the file's own Total row?
chk = {}
for y in YEARS:
    for c, lab in [("Total Accidents", "accidents"), ("Total Deaths", "deaths")]:
        s = float(d[f"{c} {y}"].sum()); t = float(total[f"{c} {y}"])
        chk[f"{lab}_{y}"] = {"sum_of_districts": s, "file_total_row": t, "difference": s - t}
report["sum_vs_total_row"] = chk
# validation 2a: MoRTH Road Accidents in India 2021 (all roads): Table 5.2 accidents (PDF p.88), Table 5.6 killed (PDF p.92)
from pypdf import PdfReader
def pdf_row(pdf, page, pat):
    t = PdfReader(str(RAW/pdf)).pages[page-1].extract_text()
    m = re.search(pat, t); return [int(x.replace(",", "")) for x in m.groups()] if m else None
num = r"([\d,]+)\s+"
acc = pdf_row("1755600426_RA_2021_Compressed.pdf", 88, r"Tamil Nadu\s+" + num*4 + r"([\d,]+)\s+[\d,]+\s+[\d.]+")
kil = pdf_row("1755600426_RA_2021_Compressed.pdf", 92, r"Tamil Nadu\s+" + num*4 + r"([\d,]+)\s+[\d.]+")
f21a, f21k = chk["accidents_2021"]["file_total_row"], chk["deaths_2021"]["file_total_row"]
report["vs_MoRTH_2021"] = {"accidents": {"source": "MoRTH RA 2021 Table 5.2, PDF p.88 (2017-2021 row)", "morth_2021": acc and acc[-1], "district_file": f21a, "match": bool(acc and acc[-1] == f21a)},
                           "deaths": {"source": "MoRTH RA 2021 Table 5.6, PDF p.92", "morth_2021": kil and kil[-1], "district_file": f21k, "match": bool(kil and kil[-1] == f21k)}}
# validation 2b: TN Commissionerate of Transport & Road Safety, Road Accident Analysis 2023 (F): state totals + top-10 district lists (p.5)
import difflib
TN = RAW/"pdfpage_en_4LPhMMh_2024_05_29.pdf"; txt = " ".join((PdfReader(str(TN)).pages[i].extract_text() or "") for i in range(2, 6))
ver = {}
for y, v in [(2022, (64105, 17884)), (2023, (67213, 18347))]:
    alltxt = " ".join((pg.extract_text() or "") for pg in PdfReader(str(TN)).pages)
    ver[f"state_total_{y}_in_report"] = all(re.search(rf"{str(n)[:-3]},?{str(n)[-3:]}", alltxt) is not None for n in v)
names = list(d.district_csv.str.title())
def pairs(block): return [(n.strip(), int(v.replace(" ", ""))) for n, v in re.findall(r"([A-Za-z][A-Za-z ]+?)\s*\(\s*(\d[\d ]*?)\s*\)", block)]
death_blk = txt.split("fatalities)")[0] if False else re.search(r"decrea\s*sing order took place in the following districts(.*?)In The Nilgiris", txt, re.S).group(1)
acc_blk = re.search(r"Total Accidents during 2023 \(F\) in decreasing order, took place in\s*the following districts(.*?)\.", txt, re.S).group(1)
rows_v = []
for blk, col in [(death_blk, "Total Deaths 2023"), (acc_blk, "Total Accidents 2023")]:
    for n, v in pairs(blk.replace("and ", ",")):
        n2 = re.sub(r"(?i)^thir", "Tir", n.strip()); mm_ = difflib.get_close_matches(n2.title(), names, 1, 0.75)
        if mm_:
            csvv = int(d.loc[d.district_csv.str.title() == mm_[0], col].iloc[0]); rows_v.append({"district": mm_[0], "metric": col, "report": v, "csv": csvv, "match": v == csvv})
ver["top10_lists_compared"] = len(rows_v); ver["top10_expected"] = 20;
ver["source"] = "TN Commissionerate of Transport & Road Safety, Road Accident Analysis 2023 (F), PDF p.5 and tables"
report["vs_TN_report_2023"] = ver
pd.DataFrame(rows_v).to_csv(OUT/"district_crosscheck_vs_report.csv", index=False)
# validation 3: sanity + jumps worth a human look
report["negative_or_deaths_gt_accidents"] = int(((rep.accidents < 0) | (rep.deaths > rep.accidents)).sum())
jumps = cmp_[(cmp_.accidents_yoy_pct.abs() > 30) & (cmp_.accidents > 200)][["district","year","accidents","accidents_yoy_pct"]]
report["large_yoy_changes_check_cause"] = jumps.to_dict("records")
yr = cmp_.groupby("year")[["accidents","deaths"]].sum(); yr["deaths_per_100"] = (yr.deaths/yr.accidents*100).round(2)
report["state_summary_from_districts"] = yr.reset_index().to_dict("records")
json.dump(report, open(OUT/"district_validation_report.json", "w"), indent=2, default=str)
print(json.dumps(report, indent=1, default=str))
print("\nTop 5 by death rate 2023 (units with >=500 accidents):")
t = cmp_[(cmp_.year == 2023) & (cmp_.accidents >= 500)].nlargest(5, "deaths_per_100_accidents")[["district","accidents","deaths","deaths_per_100_accidents"]]
print(t.to_string(index=False))
print("\nTop 5 by accident count 2023:"); print(cmp_[cmp_.year == 2023].nlargest(5, "accidents")[["district","accidents","deaths","deaths_per_100_accidents"]].to_string(index=False))
