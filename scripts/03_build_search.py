# ============================================================
# Bexar County Data Maps
# Step 03: Build the search files and ZIP list for the web app
# ============================================================
# Input : parcels.geojsonl  (made by 02_build_tiles.py)
# Output: site/search/a_<letter>.json  address search, split by the
#                                      first letter of the street name
#         site/search/id_<NN>.json     property ID search, split by the
#                                      last two digits of the ID
#         site/meta/meta.json          ZIP code areas and counts by type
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
zip_box, zip_n = {}, collections.Counter()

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
            zip_n[z] += 1
            b = zip_box.get(z, [lon, lat, lon, lat])
            zip_box[z] = [min(b[0], lon), min(b[1], lat), max(b[2], lon), max(b[3], lat)]

        address = p.get("a", "")
        if address:
            short = re.sub(r", SAN ANTONIO, TX ", " ", address).replace(", TX ", " ").strip()
            addresses[shard_letter(address.upper())].append([short, lon, lat, p["id"]])
        ids[pid[-2:].zfill(2)].append([p["id"], lon, lat])

for k, rows in addresses.items():
    json.dump(rows, open(os.path.join(site, "search", f"a_{k}.json"), "w"), separators=(",", ":"))
for k, rows in ids.items():
    json.dump(rows, open(os.path.join(site, "search", f"id_{k}.json"), "w"), separators=(",", ":"))

meta = {"zips": {z: b for z, b in sorted(zip_box.items()) if zip_n[z] >= 25},
        "counts": counts, "total": sum(counts.values()), "dataYear": 2026}
json.dump(meta, open(os.path.join(site, "meta", "meta.json"), "w"), separators=(",", ":"))
print(f"{sum(counts.values()):,} parcels; {len(meta['zips'])} ZIP codes")
