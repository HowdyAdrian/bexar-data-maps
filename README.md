# Bexar County Data Maps

Free, public maps of Bexar County, Texas parcel data, built for everyone: real estate professionals, students and researchers, and residents who are curious about their city.

> **Status:** early build. The first version is a countywide parcel map for the current appraisal year.

## What it will do (version 1)

- Map every parcel in Bexar County, colored by City of San Antonio zoning, with BCAD land use as a second color option (and the only option outside San Antonio city limits)
- Turn zoning and land use categories on and off, and filter by value, acreage and year built
- Click a parcel to see its address, land use, appraised values, acreage, building size and year built, with a link to the parcel's official Bexar Appraisal District record
- Search by address or property ID
- Summarize an area (a ZIP code or a drawn shape): parcel count, values and land use mix
- Show City of San Antonio council district boundaries
- Download filtered results
- Share a link that opens the same view

Later versions will add a time view built on several years of appraisal history.

## Where the data comes from

| Data | Source |
| --- | --- |
| Parcel shapes, land use and appraised values | Bexar Appraisal District (BCAD), as published on Bexar County's public map server (maps.bexar.org) |
| Zoning | City of San Antonio, Open Data SA (data.sanantonio.gov) |
| Historical appraisal values (later version) | BCAD appraisal records |

Ownership details are not shown in the app. Each parcel links to its BCAD record, where that information is public.

## Please read: limits of this data

- This is not an official or legal record. For anything that matters (taxes, sales, legal descriptions), use the Bexar Appraisal District's own records.
- Appraised value is BCAD's value for property tax purposes. It is not a market value or a sale price.
- Zoning shown here is for orientation only. The City's zoning verification process is the official answer for a property.
- Public data can contain errors, and parcel lines are approximate. BCAD and the City provide their data as is.
- Each page shows the appraisal year its data comes from.

## How the project is organized

| Folder | What it holds |
| --- | --- |
| `scripts/` | Code that turns public data into map-ready files |
| `site/` | The web map itself (published with Vercel) |
| `docs/` | Plans, the data source guide, and a plain-language guide to land use codes |

Raw data files are never stored in this repository (see `.gitignore`).

## License

The code in this repository is released under the [MIT License](LICENSE). The data belongs to its public sources (BCAD, Bexar County, the City of San Antonio) and is subject to their terms.

## About

Independent Civic Data Project · Adrian Arevalo · [Cortex CRE](https://cortexcre.com)

Questions, ideas or data requests: adrian@cortexcre.com
