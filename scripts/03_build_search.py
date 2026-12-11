# ============================================================
# Bexar County Data Maps
# Step 03: Build the search files and ZIP list for the web app
# ============================================================
# Input : parcels.geojsonl  (made by 02_build_tiles.py)
# Output: site/search/a_<letter>.json  address search, split by the
#                                      first letter of the street name
#         site/search/id_<NN>.json     property ID search, split by the
#                                      last two digits of the ID
#         site/meta/meta.json          ZIP code areas, counts by type, and whole-ZIP totals
#
# Run: python 03_build_search.py <parcels.geojsonl> <site folder>
# ============================================================
import sys, os, re, json, collections

src, site = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(site, "search"), exist_ok=True)
os.makedirs(os.path.join(site, "meta"), exist_ok=True)

addresses = collections.defaultdict(list)
ids = collections.defaultdict(list)
counts = collections.Counter()
zip_pts = collections.defaultdict(lambda: ([], []))
zip_stats = collections.defaultdict(lambda: [0, 0, collections.Counter()])   # parcels, total value, by type

def shard_letter(address):
    """First letter of the first word that starts with a letter (the street name)."""
    for word in address.split():
        if re.match(r"^[A-Z]", word):
            return word[0].lower()
    return "0"

with open(src) as f:
    for line in f:
        feature = json.loads(line)
        p, g = feature["properties"], feature["geometry"]
        pid = str(p["id"])
        if pid.startswith("-"):          # placeholder shapes with no BCAD account
            continue
        counts[p["c"]] += 1

        # Rough center of the parcel: average of its outer ring
        ring = g["coordinates"][0][0] if g["type"] == "MultiPolygon" else g["coordinates"][0]
        lon = round(sum(c[0] for c in ring) / len(ring), 5)
        lat = round(sum(c[1] for c in ring) / len(ring), 5)

        z = p.get("z")
        if z:
            zip_pts[z][0].append(lon); zip_pts[z][1].append(lat)
            st = zip_stats[z]
            st[0] += 1
            st[1] += int(float(p.get("tv") or 0))
            st[2][p["c"]] += 1

        address = p.get("a", "")
        if address:
            short = re.sub(r", SAN ANTONIO, TX ", " ", address).replace(", TX ", " ").strip()
            addresses[shard_letter(address.upper())].append([short, lon, lat, p["id"]])
        ids[pid[-2:].zfill(2)].append([p["id"], lon, lat])

for k, rows in addresses.items():
    json.dump(rows, open(os.path.join(site, "search", f"a_{k}.json"), "w"), separators=(",", ":"))
for k, rows in ids.items():
    json.dump(rows, open(os.path.join(site, "search", f"id_{k}.json"), "w"), separators=(",", ":"))

def pct(values, f):
    v = sorted(values)
    return v[int(f * (len(v) - 1))]

# ZIP areas use the 2nd-98th percentile of parcel locations, so a few
# parcels with stray addresses don't stretch the box across the county.
zip_box = {z: [pct(lo, .02), pct(la, .02), pct(lo, .98), pct(la, .98)]
           for z, (lo, la) in zip_pts.items() if len(lo) >= 25}
meta = {"zips": dict(sorted(zip_box.items())),
        "counts": counts, "total": sum(counts.values()), "dataYear": 2026,
        # whole-ZIP totals for the "Focus on a ZIP code" summary
        "zipStats": {z: [st[0], st[1], dict(st[2])] for z, st in zip_stats.items() if z in zip_box}}
json.dump(meta, open(os.path.join(site, "meta", "meta.json"), "w"), separators=(",", ":"))
print(f"{sum(counts.values()):,} parcels; {len(meta['zips'])} ZIP codes")
