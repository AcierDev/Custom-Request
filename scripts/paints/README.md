# Paint dataset importers

Each script rebuilds `public/paints/<brand>/colors.json` in the shared
schema defined in `src/lib/paint.ts`:

```jsonc
{
  "name": "Tricorn Black",
  "code": "SW 6258",        // what you give the paint counter
  "hex": "#2f2f30",
  "brand": "Sherwin-Williams",
  "retailer": "Sherwin-Williams",
  "available": true,         // eligible for matching at this retailer
  "lrv": 2.8
}
```

Use `code` to identify the color at the paint counter. Reserve
`available: false` for reference-only colors. Check each manufacturer's
ordering policy before interpreting archive flags.

## Status

| Brand | Script | Source | Codes |
|-------|--------|--------|-------|
| Sherwin-Williams | `import-sherwin.mjs` | [SW Prism API](https://api.sherwin-williams.com/prism/v1/colors/sherwin) | 1,728 current, 220 archived, all orderable |
| Valspar | `import-valspar.mjs` | [Lowe’s wall](https://lowes.valspar.com/en/colors) and [US wall](https://www.valspar.com/en/colors/browse-colors) | 1,596 Lowe’s, 1,262 independent, 226 references |
| HGTV Home | `import-hgtv-home.mjs` | [Lowe’s wall](https://lowes.hgtvhomebysherwinwilliams.com/en/colors) and Prism `lowes` and `hgtv` | 900 current, 855 previous codes, 30 references |
| Benjamin Moore | `import-benjamin-moore.mjs` | Local data with manufacturer codes checked against the US color directory | 4,042 codes |
| Behr | `import-behr.mjs` | Behr first-party AEM color-detail index (production site source) | ✅ codes + RGB/hex + LRV + archive state |
| PPG | `import-ppg.mjs` | [Glidden numbered wall](https://www.glidden.com/all-color) | 2,108 PPG codes plus one legacy reference |
| Glidden | `import-glidden.mjs` | [Glidden full wall](https://www.glidden.com/all-color) and product pages | 1,079 extra codes |
| Dunn-Edwards | `import-dunn-edwards.mjs` | [Perfect Palette](https://www.dunnedwards.com/colors/collections/perfect-palette/), Then, Now & Forever, New Neutrals, High Hide Whites, and DE1925 | 2,167 codes |

[Sherwin-Williams sells archived colors](https://www.sherwin-williams.com/en-us/color/color-family/archived-paint-colors)
as paint and Color to Go samples online and in stores. The importer marks
those colors with `archived: true` and `available: true`. Current codes
come first for equally close matches. A manufacturer listing alone does not
establish availability at Lowe’s. Check the retailer’s color selector by number.

Behr is imported from the same first-party index that powers its current
color-detail pages. The importer rejects duplicate codes, malformed rows,
RGB/hex disagreement, invalid LRV values, and incomplete responses before
replacing the local catalog. Behr states that archived colors remain
orderable online or at The Home Depot, so both current and archived colors
stay eligible for matching.

The December 17 expansion adds [Fresh Brew](https://www.benjaminmoore.com/en-us/paint-colors/color/1232/fresh-brew),
[Van Buren Brown](https://www.benjaminmoore.com/en-us/paint-colors/color/hc-70/van-buren-brown),
[Sullivan Green](https://www.benjaminmoore.com/en-us/paint-colors/color/560/sullivan-green) and
[White Dove PM-19](https://www.benjaminmoore.com/en-us/paint-colors/color/pm-19/white-dove).
White Dove OC-17 retains priority for equal RGB values.

Refresh PPG before Glidden. A published COL number and its PPG equivalent
identify one paint. The importer for Glidden reads the remaining colors
from the compact grid and looks up their individual codes on product pages.
Dunn-Edwards uses the live paint cards, excluding specialty coating decks.

## Matching and purchasing

On December 29, 2026 the US [Lowe’s paint configurator](https://www.lowes.com/configure/paint?catalog=Paint&omniItemId=1000404469&itemNumber=935236)
listed 3,132 matching numbers from our catalogs. These include 1,596 Valspar,
900 HGTV Home and 636 regular Sherwin-Williams numbers. The regular SW
allowlist in `src/lib/lowesPaintCodes.ts` is independent of the HGTV wall.
Use the picker in Showcase Interior, Satin, 1 Gallon. Check all matching
number ranges, expand the results and verify the visible names. Search
SW numbers without spaces. Exclude any number that is merely a similar
name. Recheck the exceptions for different retailer names and older chips
each refresh. Color listing does not establish local inventory or guarantee
a tint in any given base.

After refreshing either native Lowe’s catalog, run
`node scripts/paints/build-lowes-availability.mjs` and `npm run test:paint`.
Retain removed colors as unavailable references so old saved recipes can
be flagged. The generated code sets protect against stale retailer flags.
Recheck local pickup separately from paint matching.

Use manufacturer sRGB for CIEDE2000 so one formula has one score regardless
of the retailer preview. Favor a listed code for ties. For Lowe’s plus
fallback, a closer outside alternative is shown starting at a distance of 3.
The strict option restricts the shopping list to catalog codes. Desk requests
are separate. Valspar Tuxedo 8006-8G and Ultra White 7006-24 are the two
mixing paints.

The dealer and Lowe’s versions of a color may use different numbers or RGB
values. Never infer a counter code from a name, an SW prefix, or a collection.
Former HGTV identifiers are aliases. An exact search for a reference-only
color can recover its source swatch, but it cannot be an automatic match.
The [in-store matching service](https://www.lowes.com/l/about/store-services)
uses a physical sample. Screen matches do not verify local stock or formulas.

When refreshing, check changed codes, review counts in the coverage tests
and bump the version in `src/hooks/usePaintCatalog.ts` for returning visitors.

## Run

```bash
npm run paints:sherwin     # rebuilds public/paints/sherwin/colors.json
npm run paints:valspar     # checks retailer tags across both Valspar walls
npm run paints:hgtv-home   # resolves previous numbers to current HGSW codes
npm run paints:ppg         # refresh the primary numbered grid first
npm run paints:glidden     # add Glidden-only shades from the same wall
npm run paints:dunn-edwards
npm run test:paint         # import, matching, code search, card and metadata tests
npm run paints:behr        # rebuilds public/paints/behr/colors.json
```

Re-run whenever you want to refresh against the manufacturer feed.

## Adding a brand importer

1. Find the brand's color feed (browser devtools → Network while using
   their official color tool; look for the JSON request).
2. Copy `import-sherwin.mjs`, swap `SOURCE`, `BRAND`, `RETAILER`, and
   the `normalize()` field mapping. Keep the de-dupe-by-code and the
   `available` flag based on the brand's ordering policy.
3. Add an `npm run paints:<brand>` script in `package.json`.
4. Register each source in `PAINT_CATALOGS` and `PAINT_BRANDS`, then update the table and coverage tests.
