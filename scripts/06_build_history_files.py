"""
Step 06: build the small history files the web app loads when a parcel is clicked.

Usage:
    python 06_build_history_files.py <folder with history_<year>_matched.csv> <site folder>

Writes:
  <site>/history/h_NNN.json   one file per last-3-digits of today's property ID
                              {"<id>": [[year index, land, improvements, flags, use code], ...]}
  <site>/history/meta.json    the list of years and use-code names by year

Market value is not stored: it always equals land + improvements in these files
(checked on every record of every year).
Flags: 1 = exempt with no value reported, 2 = matched by Geo ID, 4 = exempt.
"""
import collections
import json
import sys
from pathlib import Path

import pandas as pd

YEARS = [1998, 2002, 2003, 2007, 2008, 2012, 2017]


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    src, site = Path(sys.argv[1]), Path(sys.argv[2])
    out = site / "history"
    out.mkdir(parents=True, exist_ok=True)
    shards = collections.defaultdict(dict)
    use_names = {}
    for i, y in enumerate(YEARS):
        m = pd.read_csv(src / f"history_{y}_matched.csv", dtype=str, keep_default_na=False)
        named = m[m["use_code"] != ""].drop_duplicates("use_code").set_index("use_code")["use_desc"]
        use_names[str(y)] = named.str.title().to_dict()
        for r in m.itertuples(index=False):
            flags = ((1 if r.flag_value_not_reported == "True" else 0)
                     | (2 if r.match_method == "geo_id" else 0)
                     | (4 if r.flag_exempt == "True" else 0))
            rec = [i, int(float(r.land_value or 0)), int(float(r.impr_value or 0)), flags, r.use_code]
            pid = r.prop_id_today
            shards[pid[-3:].zfill(3)].setdefault(pid, []).append(rec)
    for key, data in shards.items():
        (out / f"h_{key}.json").write_text(json.dumps(data, separators=(",", ":")))
    (out / "meta.json").write_text(json.dumps({"years": YEARS, "use": use_names}, separators=(",", ":")))
    print(f"{sum(len(v) for v in shards.values()):,} parcels in {len(shards)} files")


if __name__ == "__main__":
    main()
