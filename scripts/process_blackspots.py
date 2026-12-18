#!/usr/bin/env python3
"""RoadRisk AI - Module 2: official black-spot records for Tamil Nadu (historical, labelled by year).
Sources (all in data/raw/DATASETS):
  A. Sanction_approval_...pdf  PDF pp.40-49 'Annexure I (Tamilnadu)': 100 NH black spots, fatalities 2011/2012/2013, priority 1-5
     (MoRTH Office Memorandum dated 08 Oct 2015)
  B. Tamil_Nadu.pdf            '25 Black Spots in Tamil Nadu (January to December 2011)' - police list with causes + treatments
  C. 20-Additional_...pdf      MoRTH OM 18 Jan 2016, Appendix-I (Tamilnadu), PDF p.14: 2 additional spots from 2014 fatalities
  D. _lsapps_...annex...pdf    Lok Sabha Q.1878 (30 Jul 2026): black CORRIDORS per state from e-DAR 2023-25 (counts only)
Everything here is VERIFIED PUBLIC DATA as published, with reporting year. No coordinates exist in any source; none are invented."""
import re, json, glob, pathlib, collections, pandas as pd, pdfplumber
from pypdf import PdfReader
ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT/"data/raw/DATASETS"; OUT = ROOT/"data/processed/blackspots"; OUT.mkdir(parents=True, exist_ok=True)
def g(p): return glob.glob(str(RAW/p))[0]
clean = lambda s: re.sub(r"\s+", " ", (s or "").replace("\n", " ")).strip()
# source spelling -> spelling used in the 37-district boundary file (as of the 2013/2011 district, not necessarily today's)
NORM = {"kancheepuram":"Kanchipuram","k ancheepuram":"Kanchipuram","trichy":"Tiruchirappalli","trichy city":"Tiruchirappalli",
        "thoothukudi":"Tuticorin","kanyakumari":"Kanniyakumari","sivagangai":"Sivaganga","coimbatore-city":"Coimbatore",
        "salem- city":"Salem","tirunelveli city":"Tirunelveli","thiruvallur":"Thiruvallur","tiruppur":"Tiruppur","villupuram":"Villupuram"}
# districts from which newer districts were later carved (those newer districts exist in the boundary file)
SPLIT = {"Kanchipuram":"Chengalpattu","Villupuram":"Kallakurichi","Vellore":"Ranipet / Tirupathur","Tirunelveli":"Tenkasi","Nagapattinam":"Mayiladuthurai"}
import geopandas as gpd
BND = set(gpd.read_file(ROOT/"data/geospatial/tn_districts.geojson").district)
def norm(d):
    d = clean(d); n = NORM.get(d.lower(), d.title() if d.lower() != "the nilgiris" else d); return n
report = {}

# ---- A. MoRTH Annexure I (Tamilnadu), 100 spots
A = []
with pdfplumber.open(g("Sanction*")) as pdf:
    for pg in range(40, 50):
        for t in pdf.pages[pg-1].extract_tables():
            for r in t:
                if r and re.match(r"TN-\d+", clean(r[5])): A.append((pg, [clean(c) for c in r]))
rows = []
for pg, r in A:
    f = [int(x) if x else None for x in r[6:9]] if False else [int(x) if x else None for x in (r[6], r[7], r[8])]
    nh = r[3]; note = ""
    nh_fixed = re.sub(r"^(\d)\s+(\d)$", r"\1\2", nh)                       # '4 5' -> '45' (spacing artefact in source)
    if nh_fixed != nh: note += f"NH '{nh}' read as '{nh_fixed}'; "
    loc = r[2]
    if not re.match(r"^\d+[A-Z]?$", nh_fixed):                             # text in NH column (TN-084 in source)
        loc = f"{loc} {nh_fixed}".strip(); note += "NH number not stated in source (location text sits in the NH column); "; nh_fixed = ""
    dist_src = r[4]; dn = norm(dist_src)
    if clean(dist_src).lower() != dn.lower(): note += f"district '{dist_src}' normalised to '{dn}'; "
    rows.append({"black_spot_code": r[5], "location_text": loc, "nh_no_legacy": nh_fixed, "district_as_in_source": dist_src, "district_boundary_name": dn,
                 "city_police_unit": bool(re.search(r"city", dist_src, re.I)),
                 "fatalities_2011": f[0], "fatalities_2012": f[1], "fatalities_2013": f[2], "total_fatalities": int(r[9]),
                 "priority_tier": int(re.search(r"\d", r[10]).group()), "in_2011_police_list": f[0] is not None,
                 "source_pdf_page": pg, "source": "MoRTH OM 08-Oct-2015, Annexure I (Tamilnadu)", "reporting_years": "2011-2013 fatalities",
                 "status": "Historical record (fatality data to 2013); not confirmed as a current black spot", "cleaning_note": note.strip("; ")})
DA = pd.DataFrame(rows)
DA["later_split_district"] = DA.district_boundary_name.map(SPLIT).fillna("")
DA["current_district_ambiguous"] = DA.later_split_district != ""
DA.to_csv(OUT/"blackspots_nh_morth_2015_annexure.csv", index=False)
chk = {"rows": len(DA), "codes_contiguous_TN001_to_TN100": sorted(DA.black_spot_code) == [f"TN-{i:03d}" for i in range(1, 101)],
       "row_sum_equals_total_for_all": bool((DA[["fatalities_2011","fatalities_2012","fatalities_2013"]].fillna(0).sum(axis=1) == DA.total_fatalities).all()),
       "districts_not_in_boundary_file": sorted(set(DA.district_boundary_name) - BND), "sum_total_fatalities": int(DA.total_fatalities.sum()),
       "priority_counts": DA.priority_tier.value_counts().sort_index().to_dict(),
       "priority_total_fatality_ranges": {int(k): [int(v.min()), int(v.max())] for k, v in DA.groupby("priority_tier").total_fatalities}}
s12 = DA.fatalities_2012.fillna(0) > 0; s13 = DA.fatalities_2013.fillna(0) > 0
chk["memo_page39_summary_vs_annexure"] = {"memo": {"2012": 63, "2013": 60, "repeated": 20, "net": 103},
    "annexure_rows": {"2012": int(s12.sum()), "2013": int(s13.sum()), "repeated": int((s12 & s13).sum()), "net": int((s12 | s13).sum())},
    "reconciles": False, "note": "The memo's own summary table (PDF p.39) and its Annexure I do not agree; both reported as published, cause unknown."}
report["A_morth_annexure_2015"] = chk

# ---- B. Tamil Nadu police list, 2011 (25 spots)
B = []
with pdfplumber.open(g("Tamil_Nadu.pdf")) as pdf:
    for i, p in enumerate(pdf.pages):
        for t in p.extract_tables():
            for r in t[1:]:
                c = [clean(x) for x in r]
                if c[0].isdigit(): B.append({"sl": int(c[0]), "district": c[1], "jur": c[2], "loc": c[3], "nh": c[4], "fat": c[5], "why": c[6], "fix": c[7], "pg": i+1})
                elif B and any(c):                                          # continuation line of the previous row
                    for k, j in [("loc", 3), ("why", 6), ("fix", 7)]:
                        if c[j]: B[-1][k] = (B[-1][k] + " " + c[j]).strip()
DB = pd.DataFrame(B)
DB = pd.DataFrame({"sl_no": DB.sl, "district_as_in_source": DB.district, "district_boundary_name": DB.district.map(norm), "police_jurisdiction": DB.jur,
    "location_and_chainage_text": DB["loc"], "nh_no_legacy": DB.nh, "fatalities_2011": DB.fat.astype(int), "reasons_reported": DB.why, "treatment_suggested": DB.fix,
    "source_pdf_page": DB.pg, "source": "Tamil Nadu: '25 Black Spots in Tamil Nadu (January to December 2011)' (Tamil_Nadu.pdf)", "reporting_year": 2011,
    "status": "Historical record (2011); not confirmed as a current black spot"})
# link to MoRTH code: same legacy NH + same district + same 2011 fatalities, accepted only if exactly one candidate
import difflib
links, methods, amb = [], [], 0
for _, r in DB.iterrows():
    c = DA[(DA.district_boundary_name == r.district_boundary_name) & (DA.fatalities_2011 == r.fatalities_2011) & (DA.nh_no_legacy == r.nh_no_legacy)]
    if len(c) == 1: links.append(c.black_spot_code.iloc[0]); methods.append("district + NH + 2011 fatalities (unique match)")
    elif len(c) > 1:                                                          # tie-break on location text, accepted only if clearly best
        sc = sorted(((difflib.SequenceMatcher(None, r.location_and_chainage_text.lower()[:25], t.lower()[:25]).ratio(), k) for k, t in zip(c.black_spot_code, c.location_text)), reverse=True)
        if sc[0][0] >= 0.8 and sc[0][0] - sc[1][0] >= 0.2: links.append(sc[0][1]); methods.append("district + NH + 2011 fatalities, tie broken by location text")
        else: links.append(""); methods.append("ambiguous - not linked"); amb += 1
    else: links.append(""); methods.append("no match"); amb += 1
# one-to-one rule: if an unlinked row has exactly one candidate not already used by another row, take it
for i, (code, m) in enumerate(zip(links, methods)):
    if code == "":
        r = DB.iloc[i]
        c = DA[(DA.district_boundary_name == r.district_boundary_name) & (DA.fatalities_2011 == r.fatalities_2011) & (DA.nh_no_legacy == r.nh_no_legacy) & (~DA.black_spot_code.isin(links))]
        if len(c) == 1: links[i] = c.black_spot_code.iloc[0]; methods[i] = "district + NH + 2011 fatalities; only candidate left after other rows were linked"; amb -= 1
DB["linked_morth_code"] = links; DB["link_method"] = methods
DB.to_csv(OUT/"blackspots_tn_2011_police_list.csv", index=False)
report["B_tn_2011_list"] = {"rows": len(DB), "title_says": 25, "sum_fatalities_2011": int(DB.fatalities_2011.sum()), "linked_to_morth_code": int((DB.linked_morth_code != "").sum()), "not_linked": amb,
    "multiset_of_2011_fatalities_equals_annexure": sorted(DB.fatalities_2011) == sorted(DA.fatalities_2011.dropna().astype(int)),
    "codes_linked_more_than_once": [k for k, v in collections.Counter([x for x in links if x]).items() if v > 1]}

# ---- C. Additional 2014 spots (2 rows, read from the rendered page, PDF p.14)
C = pd.DataFrame([
 {"black_spot_code":"TN-101","location_text":"Achirupakkam - Nadupalani Arch","nh_no_legacy":"45","district_as_in_source":"Kancheepuram","district_boundary_name":"Kanchipuram","fatalities_2014":10},
 {"black_spot_code":"TN-102","location_text":"Sriperumbudur Junction at Singarperun Koil","nh_no_legacy":"45","district_as_in_source":"Kancheepuram","district_boundary_name":"Kanchipuram","fatalities_2014":11}])
C["priority_note"] = "May be taken up after black spots identified from 2011, 2012 & 2013 are covered"
C["source"] = "MoRTH OM 18-Jan-2016, Appendix-I (Tamilnadu), PDF p.14"; C["reporting_year"] = 2014; C["later_split_district"] = "Chengalpattu"
C["status"] = "Historical record (2014 fatalities); not confirmed as a current black spot"
C.to_csv(OUT/"blackspots_nh_additional_2014.csv", index=False); report["C_additional_2014"] = {"rows": 2, "read_from": "rendered page image (OCR text garbled)"}

# ---- D. Lok Sabha answer 1878 (30-Jul-2026): black corridors per state, NH, e-DAR 2023-25
txt = " ".join((PdfReader(g("_lsapps*")).pages[i].extract_text() or "") for i in (3, 4))
txt = re.sub(r"\s+", " ", txt)
pairs = re.findall(r"([A-Z][A-Za-z&,\. ]+?) (\d{1,3}(?:,\d{3})?)(?= [A-Z]|$)", txt.split("Number of Black Corridors")[1])
D = pd.DataFrame([(a.strip(), int(b.replace(",", ""))) for a, b in pairs if not a.strip().lower().startswith("total")], columns=["state_ut", "black_corridors"])
D["reporting_period"] = "e-DAR 2023-2025"; D["source"] = "Lok Sabha Unstarred Q.1878, 30-Jul-2026, Annexure-I (MoRTH)"
D["note"] = "Continuous NH stretches (black corridors) found with IIT Kanpur AI tools; NOT the same unit as point black spots"
D.to_csv(OUT/"nh_black_corridors_by_state_2026.csv", index=False)
tot = re.search(r"Total\s*(\d[\d,]*)", txt); report["D_lok_sabha_2026"] = {"states_parsed": len(D), "sum_parsed": int(D.black_corridors.sum()),
    "answer_text_says_total": 6358, "tamil_nadu": int(D.loc[D.state_ut == "Tamil Nadu", "black_corridors"].iloc[0]) if (D.state_ut == "Tamil Nadu").any() else None, "total_row_in_annex": tot.group(1) if tot else None}
json.dump(report, open(OUT/"blackspot_validation_report.json", "w"), indent=2, default=str); print(json.dumps(report, indent=1, default=str))
print(DA.groupby("district_boundary_name").agg(spots=("black_spot_code","count"), fatalities=("total_fatalities","sum")).sort_values("fatalities", ascending=False).head(8))
