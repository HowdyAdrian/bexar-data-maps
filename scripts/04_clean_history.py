"""
Step 04: clean one year of historical BCAD appraisal data.

Reads a raw BCAD "Parcel Value Information" export (CSV or Excel) and writes a
standardized copy to 03 Processed. The raw file is never changed.

Usage:
    python 04_clean_history.py <year> <raw file> <output folder>

Example:
    python 04_clean_history.py 1998 "01 Raw Data/BCAD Appraisal/History/1998/1998 Parcel Value Information.xlsx.csv" "03 Processed"

What it does (every rule is also written up in 05 Notes/history-cleaning-rules.md):
  - Keeps all rows, one per property ID, and keeps the raw text of every field it changes.
  - Turns money text like "$10,310" into whole-dollar numbers.
  - Pads numeric use codes to 3 digits, since Excel drops leading zeros ("1" -> "001").
  - Shortens property type to R (real), P (business personal), MH (mobile home), MN (mineral).
  - Turns "NULL" and blanks into empty values.
  - Trims extra spaces in addresses and legal descriptions.
  - Uppercases zoning and removes spaces and dashes ("MF-33" -> "MF33"), keeping the raw value too.
  - Splits the Geo ID into its map parts (NCB / block / lot) for replat checks.
  - Adds simple flags: exempt (EX), zero value, value not reported (exempt with $0),
    missing address, and land + improvements not adding up to market value.
It does not join to today's parcels; that is a separate step.
"""
import re
import sys
from pathlib import Path

import pandas as pd

RAW_COLUMNS = [
    "Year", "Prop ID", "Geo ID", "Legal Description", "Property Type", "Entity Code",
    "Entity Name", "Roll Code", "Property Use Code", "Property Use Description", "DBA",
    "Location Address", "Exemptions", "zoning", "Total Land Market Value",
    "Total Imp Value", "Market Value",
]
TYPE_SHORT = {"R - Real": "R", "P - Personal": "P", "MH - Mobile Home": "MH", "MN - Mineral": "MN"}


def blank(s: pd.Series) -> pd.Series:
    s = s.fillna("").astype(str).str.strip()
    return s.mask(s.str.upper().isin(["NULL", "NAN", "NONE"]), "")


def money(s: pd.Series) -> pd.Series:
    s = blank(s).str.replace(r"[$,\s]", "", regex=True)
    return pd.to_numeric(s, errors="coerce").round(0).astype("Int64")


def squish(s: pd.Series) -> pd.Series:
    return blank(s).str.replace(r"\s+", " ", regex=True).str.strip()


def read_raw(path: Path) -> pd.DataFrame:
    if path.suffix.lower() in (".xlsx", ".xls"):
        df = pd.read_excel(path, dtype=str)
    else:
        df = pd.read_csv(path, dtype=str, keep_default_na=False,
                         encoding="utf-8", encoding_errors="replace")
    missing = [c for c in RAW_COLUMNS if c not in df.columns]
    if missing:
        raise SystemExit(f"Columns missing from {path.name}: {missing}")
    return df


def clean(df: pd.DataFrame, year: int) -> pd.DataFrame:
    out = pd.DataFrame()
    out["prop_id"] = blank(df["Prop ID"]).str.replace(r"\.0$", "", regex=True)
    out.insert(0, "year", year)
    out["geo_id"] = blank(df["Geo ID"])
    parts = out["geo_id"].str.extract(r"^(\d+)-(\w+)-(\w+)$")
    out["geo_ncb"], out["geo_block"], out["geo_lot"] = parts[0], parts[1], parts[2]
    out["prop_type"] = blank(df["Property Type"]).map(TYPE_SHORT).fillna(blank(df["Property Type"]))
    # Excel exports drop leading zeros ("1" instead of "001"): pad numeric codes to 3 digits
    code = blank(df["Property Use Code"]).str.upper().str.replace(r"\.0$", "", regex=True)
    out["use_code"] = code.where(~code.str.fullmatch(r"\d{1,2}"), code.str.zfill(3))
    out["use_desc"] = squish(df["Property Use Description"])
    out["legal_desc"] = squish(df["Legal Description"])
    out["address"] = squish(df["Location Address"]).str.upper()
    out["dba"] = squish(df["DBA"])
    out["exemptions"] = squish(df["Exemptions"]).str.upper()
    out["zoning_raw"] = blank(df["zoning"])
    out["zoning"] = out["zoning_raw"].str.upper().str.replace(r"[\s\-]", "", regex=True)
    out["land_value"] = money(df["Total Land Market Value"])
    out["impr_value"] = money(df["Total Imp Value"])
    out["market_value"] = money(df["Market Value"])
    out["flag_exempt"] = out["exemptions"].str.contains(r"\bEX\b", regex=True)
    out["flag_zero_value"] = out["market_value"].fillna(0).eq(0)
    # Exempt properties were often exported with $0 values: that means "not reported",
    # not "worth nothing". The app shows these as "Exempt, no value reported".
    out["flag_value_not_reported"] = out["flag_exempt"] & out["flag_zero_value"]
    out["flag_no_address"] = out["address"].eq("")
    out["flag_value_mismatch"] = (out["land_value"].fillna(0) + out["impr_value"].fillna(0)
                                  - out["market_value"].fillna(0)).abs().gt(1)
    return out


def main():
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    year, raw, out_dir = int(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    df = read_raw(raw)
    years = set(blank(df["Year"]))
    if years != {str(year)}:
        print(f"Note: the file's Year column holds {sorted(years)}, expected {year}")
    out = clean(df, year)
    dupes = out["prop_id"].duplicated().sum()
    print(f"{year}: {len(out):,} rows, {out['prop_id'].nunique():,} property IDs, {dupes:,} duplicate IDs")
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / f"bcad_{year}_clean.csv"
    out.to_csv(dest, index=False)
    print(f"Wrote {dest}")


if __name__ == "__main__":
    main()
