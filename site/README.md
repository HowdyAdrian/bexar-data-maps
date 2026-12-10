# Site

The Bexar Data Maps web app. Vercel publishes this folder.

| File | What it is |
| --- | --- |
| `index.html` | Page layout |
| `style.css` | Look and feel (Cortex CRE Signature Blue, light and dark) |
| `app.js` | Map, filters, search and parcel card |
| `config.js` | Settings: set `tilesUrl` to the Cloudflare address of the parcel tiles |
| `meta/meta.json` | ZIP code list and countywide counts by property type |
| `search/` | Address and property ID search files, made by `scripts/03_build_search.py` |

The parcel tiles themselves (`bexar_parcels_2026.pmtiles`, 185 MB) live in Cloudflare R2, not here.
