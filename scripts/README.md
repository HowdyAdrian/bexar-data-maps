# Scripts

Run these in order: step 01 in RStudio with **Source**, step 02 with Python. Outputs go to the project's `03 Processed` folder, not into this repository.

| Script | What it does |
| --- | --- |
| `01_pull_parcels.R` | Downloads every Bexar County parcel (shapes, values, year built) and saves it to `03 Processed` |
| `02_build_tiles.py` | Turns the parcel file into map tiles (`bexar_parcels_<year>.pmtiles`) for the web map |
| `03_build_search.py` | Builds the address and property ID search files and the ZIP list in `site/` |

## Version 2: history (run once per historical year)
- `04_clean_history.py <year> <raw file> <output folder>`: standardizes one BCAD "Parcel Value Information" export (CSV or Excel). The raw file is never changed.
- `05_match_history.py <year> <cleaned CSV> <current parcels CSV> <output folder>`: matches that year to today's parcels by property ID, then by Geo ID, and lists unmatched records with a likely reason.

- `06_build_history_files.py <matched folder> <site folder>`: builds `site/history/`, the small files the parcel card loads to show value history (1,000 files, about 20 KB each when compressed).

Rules and findings live in the project's `05 Notes` folder (`history-cleaning-rules.md`, `history-<year>-findings.md`). Data files are never committed to GitHub.
