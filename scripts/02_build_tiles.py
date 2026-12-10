# ============================================================
# Bexar County Data Maps
# Step 02: Turn the parcel file into map tiles (PMTiles)
# ============================================================
# Input : 03 Processed/parcels_<date>.gpkg  (from 01_pull_parcels.R)
# Output: 03 Processed/bexar_parcels_<year>.pmtiles
#
# Needs: Python with geopandas, plus the tippecanoe command-line tool.
# Run:   python 02_build_tiles.py <input.gpkg> <output.pmtiles>
# ============================================================
import sys, json, math, re, subprocess
import geopandas as gpd

src, out = sys.argv[1], sys.argv[2]
parcels = gpd.read_file(src)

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
# tv/lv/iv=total/land/improvement value, ac=acres, yb=year built, sf=building sq ft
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
