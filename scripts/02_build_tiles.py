# ============================================================
# Bexar County Data Maps
# Step 02: Turn the parcel file into map tiles (PMTiles)
# ============================================================
# Input : 03 Processed/parcels_<date>.gpkg  (from 01_pull_parcels.R)
# Output: 03 Processed/bexar_parcels_<year>.pmtiles
#
# Needs: Python with geopandas, plus the tippecanoe command-line tool.
# Run:   python 02_build_tiles.py <input.gpkg> <output.pmtiles> [history folder]
#        The optional history folder holds history_<year>_matched.csv (step 05).
#        With it, each parcel also carries its total value in each historical year
#        (h98, h02, h03, h07, h08, h12, h17) for the year switch and growth map.
# ============================================================
import sys, json, math, re, subprocess
import geopandas as gpd

src, out = sys.argv[1], sys.argv[2]
hist_dir = sys.argv[3] if len(sys.argv) > 3 else None
parcels = gpd.read_file(src)

HIST_YEARS = [1998, 2002, 2003, 2007, 2008, 2012, 2017]

def load_history(folder):
    """Total value by year for each of today's parcels. Exempt records with no
    reported value and zero totals are left out, so the map shows them as 'no data'."""
    import pandas as pd
    hist = {}
    for y in HIST_YEARS:
        m = pd.read_csv(f"{folder}/history_{y}_matched.csv", dtype=str, keep_default_na=False)
        total = pd.to_numeric(m["land_value"], errors="coerce").fillna(0) + \
                pd.to_numeric(m["impr_value"], errors="coerce").fillna(0)
        ok = (m["flag_value_not_reported"] != "True") & (total > 0)
        key = "h" + str(y)[2:]
        for pid, v in zip(m.loc[ok, "prop_id_today"], total[ok]):
            hist.setdefault(pid, {})[key] = int(v)
    return hist

history = load_history(hist_dir) if hist_dir else {}

def category(code):
    """Group BCAD state property type codes into map colors."""
    c = (code or "").strip().upper()
    if c.startswith("A"): return "sf"        # single-family
    if c.startswith("B"): return "mf"        # multifamily
    if c.startswith("C"): return "vac"       # vacant lot
    if c.startswith(("D", "E")): return "ag" # rural / agricultural
    if c == "F2": return "ind"               # industrial
    if c.startswith("F"): return "com"       # commercial
    if c.startswith("X"): return "ex"        # exempt
    if c.startswith("J"): return "util"      # utilities
    return "oth"

def num(v):
    try:
        v = float(v)
        return None if math.isnan(v) else round(v, 3)
    except (TypeError, ValueError):
        return None

zip_at_end = re.compile(r"(\d{5})\s*$")

# Short field names keep the tiles small:
# id=property ID, a=address, z=ZIP, c=category, sc=state code,
# tv/lv/iv=total/land/improvement value, ac=acres, yb=year built, sf=building sq ft,
# h98...h17=total value in each historical year (only when a history folder is given)
with open("parcels.geojsonl", "w") as f:
    for r in parcels.itertuples():
        if r.geometry is None or r.geometry.is_empty:
            continue
        address = (r.Situs or "").strip()
        z = zip_at_end.search(address)
        props = {"id": r.PropID, "a": address, "z": z.group(1) if z else None,
                 "c": category(r.state_cd), "sc": (r.state_cd or "").strip(),
                 "tv": num(r.TotVal), "lv": num(r.LandVal), "iv": num(r.ImprVal),
                 "ac": num(r.legal_acre),
                 "yb": int(r.YrBlt) if num(r.YrBlt) and r.YrBlt > 1800 else None,
                 "sf": int(r.GBA) if num(r.GBA) else None}
        props.update(history.get(str(r.PropID), {}))
        props = {k: v for k, v in props.items() if v not in (None, "")}
        f.write(json.dumps({"type": "Feature", "properties": props,
                            "geometry": r.geometry.__geo_interface__},
                           separators=(",", ":")) + "\n")

# Every parcel is kept from zoom 14 in; zoomed out, the densest areas are thinned.
subprocess.run(["tippecanoe", "-o", out, "-l", "parcels", "-P", "-Z10", "-z16",
                "--drop-densest-as-needed", "--extend-zooms-if-still-dropping",
                "--simplification=4", "--detect-shared-borders", "--force",
                "parcels.geojsonl"], check=True)
print("Done:", out)
