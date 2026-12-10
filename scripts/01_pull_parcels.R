# ============================================================
# Bexar County Data Maps
# Step 01: Pull every parcel in Bexar County
# ============================================================
# What this does
#   1. Downloads parcel shapes for the whole county from the
#      City of San Antonio's copy of BCAD parcels (updated weekly).
#   2. Downloads parcel values and year built from Bexar County's
#      parcel layer (no shapes, just the numbers).
#   3. Joins the two by property ID.
#   4. Saves the result to "03 Processed" (outside GitHub).
#
# How to run
#   Open in RStudio and click Source. It downloads about
#   700,000 parcels, so expect it to take 30-60 minutes.
#
# Owner names and mailing addresses are not downloaded. The app
# links each parcel to its BCAD record instead.
# ============================================================

library(arcgislayers)
library(sf)
library(dplyr)

# ---- Settings ----------------------------------------------
OUT_DIR <- "C:/Users/adrre/Desktop/claude/Projects/Cortex CRE/06 Project Data Maps/03 Processed"

# Parcel shapes (City of San Antonio, BCAD data, updated weekly)
SHAPES_URL <- "https://services.arcgis.com/g1fRTDLeMgspWrYp/arcgis/rest/services/BCAD_Parcels/FeatureServer/0"

# Values and year built (Bexar County, BCAD data)
VALUES_URL <- "https://maps.bexar.org/arcgis/rest/services/Parcels/MapServer/0"

dir.create(OUT_DIR, showWarnings = FALSE, recursive = TRUE)
started <- Sys.time()

# ---- 1. Parcel shapes --------------------------------------
message("1/3  Downloading parcel shapes (the long step)...")
shapes <- arc_select(
  arc_open(SHAPES_URL),
  fields = c("PropID", "Geo_id", "Situs", "state_cd",
             "legal_acre", "LandSqft", "GBA_Living", "neighborho")
) |>
  st_transform(4326) |>
  st_make_valid() |>
  mutate(PropID = format(PropID, scientific = FALSE, trim = TRUE))

message(sprintf("     %s parcel shapes", format(nrow(shapes), big.mark = ",")))

# ---- 2. Values and year built (no shapes) ------------------
# The County's server is older, so we ask it for records
# directly, in batches of 1,000.
message("2/3  Downloading values and year built...")

ask <- function(...) {
  p <- list(...)
  jsonlite::fromJSON(paste0(VALUES_URL, "/query?",
    paste(names(p), sapply(p, URLencode, reserved = TRUE),
          sep = "=", collapse = "&")))
}

ids <- sort(ask(where = "1=1", returnIdsOnly = "true", f = "json")$objectIds)
batches <- split(ids, ceiling(seq_along(ids) / 1000))

# One batch, retried up to 5 times if the server drops the connection
get_batch <- function(b) {
  for (attempt in 1:5) {
    out <- tryCatch(
      ask(where = sprintf("OBJECTID >= %d AND OBJECTID <= %d", min(b), max(b)),
          outFields = "PropID,LandVal,ImprVal,TotVal,YrBlt,GBA,PropUse,State_cd",
          returnGeometry = "false", f = "json")$features$attributes,
      error = function(e) NULL)
    if (!is.null(out)) return(mutate(out, across(everything(), as.character)))
    Sys.sleep(5 * attempt)
  }
  stop("The County server keeps failing. Run this section again to resume.")
}

# Finished batches are kept in `got`, so re-running resumes where it stopped
if (!exists("got")) got <- list()
for (i in seq_along(batches)) {
  if (!is.null(got[[as.character(i)]])) next
  got[[as.character(i)]] <- get_batch(batches[[i]])
  if (i %% 50 == 0) message(sprintf("     batch %d of %d", i, length(batches)))
}

values <- bind_rows(got) |>
  mutate(across(c(LandVal, ImprVal, TotVal, YrBlt, GBA), as.numeric),
         PropID = format(as.numeric(PropID), scientific = FALSE, trim = TRUE)) |>
  distinct(PropID, .keep_all = TRUE)

message(sprintf("     %s value records", format(nrow(values), big.mark = ",")))

# ---- 3. Join and save --------------------------------------
message("3/3  Joining and saving...")
parcels <- shapes |>
  left_join(values, by = "PropID") |>
  rename(state_cd_county = State_cd)   # both sources have a state_cd column

matched <- sum(!is.na(parcels$TotVal))
message(sprintf("     %s of %s parcels have values (%.1f%%)",
                format(matched, big.mark = ","),
                format(nrow(parcels), big.mark = ","),
                100 * matched / nrow(parcels)))

stamp <- format(Sys.Date(), "%Y-%m-%d")

# Full file with shapes, for building the map
gpkg <- file.path(OUT_DIR, paste0("parcels_", stamp, ".gpkg"))
file.remove(intersect(c(gpkg, paste0(gpkg, "-journal")), list.files(OUT_DIR, full.names = TRUE)))  # clear any earlier attempt
st_write(parcels, gpkg, quiet = TRUE)

# Same data without shapes, easy to open and check
write.csv(st_drop_geometry(parcels),
          file.path(OUT_DIR, paste0("parcels_", stamp, ".csv")),
          row.names = FALSE)

message(sprintf("Done in %.0f minutes. Files saved to: %s",
                as.numeric(difftime(Sys.time(), started, units = "mins")),
                OUT_DIR))
