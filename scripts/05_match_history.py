"""
Step 05: match one cleaned historical year to today's parcels.

Usage:
    python 05_match_history.py <year> <cleaned year CSV> <current parcels CSV> <output folder>

Example:
    python 05_match_history.py 1998 "03 Processed/bcad_1998_clean.csv" "03 Processed/parcels_2026-12-09.csv" "03 Processed"

Writes two files to the output folder:
  history_<year>_matched.csv    one row per today's parcel that has a record in that year
  history_<year>_unmatched.csv  that year's real-estate records with no match, with a likely reason

How matching works (rules written up in 05 Notes/history-cleaning-rules.md):
  1. Property ID: the same BCAD property ID exists today. This is the main method.
     Checked on 1998: 99.8% of these have the same street number and street, and 100%
     have the same Geo ID, so a matching ID really is the same property.
  2. Geo ID: the property ID changed but the same map/lot number (Geo ID) exists today.
     Used only when step 1 fails and only when exactly one of today's parcels has that Geo ID.
  Only real estate (type R) is matched. Business personal property, mobile homes and
  minerals have no parcel shape on the map.

Records with no match get a likely reason, in this order:
  condo_or_unit      legal description names a condo, unit, building or townhome; today's
                     map often draws these as one shared parcel, so the unit has no shape
  acreage_tract      survey-abstract or rural acreage; most of these were later subdivided
  lot_replatted      the NCB/CB and block still exist today, but this lot doesn't: the
                     lot was likely split, merged or replatted
  block_replatted    the whole NCB/CB + block no longer exists: the area was re-subdivided
  second_record_same_lot  matched by Geo ID to a parcel that already has a record for this
                     year; only one record per parcel is kept
These reasons are best guesses from the records, not confirmed replat histories.
"""
import re
import sys
from pathlib import Path

import pandas as pd

UNIT = re.compile(r"\b(?:CONDO\w*|UNIT|BLDG|TOWNHOME\w*|TOWNHOUSE\w*|APT)\b")
ACRE = re.compile(r"\b(?:ABS|ACRES?|AC|TR|TRACT)\b")


def main():
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    year, hist_csv, cur_csv, out_dir = int(sys.argv[1]), sys.argv[2], sys.argv[3], Path(sys.argv[4])

    h = pd.read_csv(hist_csv, dtype=str, keep_default_na=False)
    for col in ["land_value", "impr_value", "market_value"]:
        h[col] = pd.to_numeric(h[col], errors="coerce")
    h = h[h["prop_type"] == "R"].copy()

    cur = pd.read_csv(cur_csv, dtype=str, keep_default_na=False)
    cur = cur[~cur["PropID"].str.startswith("-")].drop_duplicates("PropID").copy()
    cur["Geo_id"] = cur["Geo_id"].str.strip()
    ids = set(cur["PropID"])

    # 1. property ID
    h["match_method"] = h["prop_id"].isin(ids).map({True: "prop_id", False: ""})
    h["prop_id_today"] = h["prop_id"].where(h["match_method"] == "prop_id", "")

    # 2. Geo ID, only where it points to exactly one of today's parcels not already matched
    geo_counts = cur["Geo_id"].value_counts()
    unique_geo = cur[cur["Geo_id"].map(geo_counts) == 1].set_index("Geo_id")["PropID"]
    taken = set(h.loc[h["match_method"] == "prop_id", "prop_id"])
    todo = h["match_method"].eq("") & h["geo_id"].isin(unique_geo.index)
    cand = h.loc[todo, "geo_id"].map(unique_geo)
    ok = ~cand.isin(taken)
    h.loc[cand[ok].index, "prop_id_today"] = cand[ok]
    h.loc[cand[ok].index, "match_method"] = "geo_id"

    # keep one historical record per today's parcel (the property-ID match wins)
    matched = h[h["match_method"] != ""].sort_values("match_method", ascending=False)
    dup = matched["prop_id_today"].duplicated(keep="first")
    h.loc[dup[dup].index, "match_method"] = "duplicate"
    matched = matched[~dup]

    keep = ["prop_id_today", "year", "prop_id", "match_method", "geo_id", "use_code", "use_desc",
            "zoning", "land_value", "impr_value", "market_value", "exemptions",
            "flag_exempt", "flag_value_not_reported", "address"]
    matched[keep].rename(columns={"prop_id": "prop_id_then", "address": "address_then"}) \
        .to_csv(out_dir / f"history_{year}_matched.csv", index=False)

    # unmatched with a likely reason
    un = h[h["match_method"].isin(["", "duplicate"])].copy()
    blocks_today = set(cur["Geo_id"].str.extract(r"^(\d+-\w+)-")[0].dropna())
    un["block"] = un["geo_ncb"] + "-" + un["geo_block"]
    reason = pd.Series("lot_replatted", index=un.index)
    reason[~un["block"].isin(blocks_today)] = "block_replatted"
    reason[un["legal_desc"].str.contains(ACRE) | un["use_desc"].str.upper().eq("RURAL")] = "acreage_tract"
    reason[un["legal_desc"].str.contains(UNIT)] = "condo_or_unit"
    reason[un["match_method"] == "duplicate"] = "second_record_same_lot"
    un["likely_reason"] = reason
    un[["year", "prop_id", "geo_id", "likely_reason", "legal_desc", "address", "use_desc",
        "market_value", "flag_exempt"]].to_csv(out_dir / f"history_{year}_unmatched.csv", index=False)

    n = len(h)
    print(f"{year} real estate: {n:,}")
    print(f"  matched by property ID: {(matched['match_method'] == 'prop_id').sum():,}")
    print(f"  matched by Geo ID:      {(matched['match_method'] == 'geo_id').sum():,}")
    print(f"  total matched:          {len(matched):,} ({len(matched) / n:.1%})")
    print(f"  not matched:            {len(un):,}")
    print(un["likely_reason"].value_counts().to_string())


if __name__ == "__main__":
    main()
