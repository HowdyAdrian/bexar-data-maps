# Data sources

## Bexar County parcel map server

- Service: https://maps.bexar.org/arcgis/rest/services/Parcels/MapServer/0
- Publisher: Bexar County, republishing Bexar Appraisal District (BCAD) data
- Fields used: PropID, Situs, LandVal, ImprVal, TotVal, Acres, GBA, YrBlt, State_cd, PropUse, Nbhd
- The layer has no appraisal-year field. Its notes say it is refreshed each fall after values are final. The year shown in the app is confirmed by spot-checking parcels against BCAD records.
- The server returns up to 1,000 parcels per request, so the countywide pull is done in pages.

## BCAD parcel record links

- Format: `https://bexar.trueautomation.com/clientdb/Property.aspx?prop_id=<PropID>&cid=110`

## City of San Antonio zoning

- Source: Open Data SA (data.sanantonio.gov), dataset "COSA Zoning"; also the City GIS open data site
- Open Data SA describes its data as published under an open license that allows public reuse and redistribution. Confirm the license on the zoning dataset's own page before launch.
- Covers land inside San Antonio city limits only. Other cities in Bexar County have their own zoning, and unincorporated county land has none. Those parcels are colored by BCAD land use instead.
- Each parcel gets the zoning district that covers most of it. The City's disclaimer applies: GIS data is not a legal representation of zoning.

## Ownership

Owner names and mailing addresses are public in Texas, but the app does not display them. Users follow the BCAD link for ownership.
