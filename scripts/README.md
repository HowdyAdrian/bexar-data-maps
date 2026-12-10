# Scripts

Run these in order: step 01 in RStudio with **Source**, step 02 with Python. Outputs go to the project's `03 Processed` folder, not into this repository.

| Script | What it does |
| --- | --- |
| `01_pull_parcels.R` | Downloads every Bexar County parcel (shapes, values, year built) and saves it to `03 Processed` |
| `02_build_tiles.py` | Turns the parcel file into map tiles (`bexar_parcels_<year>.pmtiles`) for the web map |
| `03_build_search.py` | Builds the address and property ID search files and the ZIP list in `site/` |
