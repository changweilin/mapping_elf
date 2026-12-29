# App Store Disclosure Draft

Created: 2026-05-19
Reviewed: 2026-12-29
Source: `doc/privacy-data-flow.md`

> Management note: disclosure basis stays here, but live-store review status, blockers, and next actions are centralized in [`../TODO.md`](../TODO.md).

This draft maps the current Mapping Elf behavior to app-store privacy review inputs. Re-check store forms and provider policies before a public release.

## Privacy Policy URL & Contact

- Production URL: `https://changweilin.github.io/mapping_elf/privacy.html` (verified HTTP 200 on 2026-12-29)
- Bundled source: `public/privacy.html`
- Developer / entity: `CHANG WEI-LIN`
- Privacy contact: `x111281@gmail.com` and `https://forms.gle/bZTR3jsQZ4hT7cbm6`
- In-app entry: About section privacy policy link

## Google Play Data Safety Draft Basis

Verified local invariants (2026-12-29): `android:allowBackup="false"`, manifest permissions limited to `INTERNET`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` (no `AD_ID`), and all external API endpoints in `src/` use HTTPS.

| Category / Form Field | Recommended Form Value | Current answer basis |
| --- | --- | --- |
| Account creation & deletion | **No** ("My app does not allow users to create an account") | No Mapping Elf account server or login exists; local on-device data is not an app account, so no account-deletion URL is required. |
| Encryption in transit | **Yes** | All external API endpoints (BRouter, OSRM, Open-Meteo, Nominatim, Overpass, tile providers) use HTTPS. |
| Data sharing | **No** | No Mapping Elf account server is used. Third-party API requests are user-initiated app functionality (exempt from "Shared"). |
| Location > Precise location | **Collected**, Optional, Purpose: **App functionality**, Ephemeral: **No (conservative)** | Exact GPS or waypoint coordinates are sent off-device on user action to BRouter, OSRM, Open-Meteo, Nominatim, Overpass, and tile servers. Marked non-ephemeral conservatively because OSMF Privacy Policy permits temporary logging/analysis of Nominatim queries. |
| App activity > In-app search history | **Collected**, Optional, Purpose: **App functionality**, Ephemeral: **No** | User-typed place-name search queries are sent to Nominatim (`nominatim.openstreetmap.org`) on user action; OSMF may retain/analyse queries to improve OSM data. |
| App activity > Other user-generated content / App interactions | **NOT Collected** | Routes, waypoint names, favorites, preferences, and weather cache stay locally on-device only (`allowBackup="false"`); no analytics SDK is wired. |
| Files and docs | **NOT Collected** | Imported offline files (`.map`, `.mbtiles`, `.xml`/`.zip`, `.rd5`) and exported GPX/KML/`.melmap` stay on-device unless exported/shared by the user. |
| Tracking / Identifiers / Diagnostics | **NOT Collected** | No advertising SDK, analytics SDK, crash-reporting SDK, `AD_ID`, account identity, or cross-app tracking is wired in source. |

## Apple App Privacy Draft Basis

| Apple category | Recommended Label Status | Current answer basis |
| --- | --- | --- |
| Overall App Privacy | Disclose collected types (do **not** select "Data Not Collected") | Coordinates and search queries are sent to third-party APIs; OSMF Privacy Policy permits retaining/analysing Nominatim queries beyond real-time request handling. |
| Location > Precise Location | **Data Not Linked to You**, Purpose: **App Functionality**, Tracking: **No** | Exact coordinates (>= 3 decimal places) sent for current location, routing, weather, elevation, geocoding, and map tiles. Core app functionality (not exempt as infrequent). |
| Search History | **Data Not Linked to You**, Purpose: **App Functionality**, Tracking: **No** | Place-name search terms sent to Nominatim for search results. Core app functionality; not linked to any user/device identity. |
| User Content | **Do NOT disclose** | Routes, waypoint labels, favorites, preferences, and imported/exported files are processed on-device only; excluded per Apple App Privacy rules. |
| Identifiers / Usage Data / Diagnostics | **Do NOT disclose** | No account/advertising identifiers, analytics SDK, or crash-reporting SDK are wired in source. |

## Release Guardrails

- Update this draft and `public/privacy.html` before adding analytics, crash reporting, accounts, payments, cloud sync, or any new third-party API.
- Keep `doc/state-contract.md` aligned with durable localStorage keys.
- Re-check offline tile provider terms before enabling any public tile export provider.
- Confirm Android and iOS store forms against the live store UI during release preparation.
