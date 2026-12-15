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
  "available": true,         // false = discontinued / fan-deck only
  "lrv": 2.8
}
```

The `code` + `available` fields are the fix for "colors that don't
show up when I go to buy paint": you can now search the store by the
exact manufacturer number, and discontinued colors are flagged.

## Status

| Brand | Script | Source | Codes |
|-------|--------|--------|-------|
| Sherwin-Williams | `import-sherwin.mjs` | SW Prism API `colors/sherwin` (keyless, authoritative) | ✅ current + `archived` flag |
| Valspar | `import-valspar.mjs` | [Lowe’s wall](https://lowes.valspar.com/en/colors) and [US wall](https://www.valspar.com/en/colors/browse-colors) | 1,596 Lowe’s, 1,262 independent, 226 references |
| HGTV Home | `import-hgtv-home.mjs` | [Lowe’s wall](https://lowes.hgtvhomebysherwinwilliams.com/en/colors) and Prism `lowes` and `hgtv` | 900 current, 855 previous codes, 30 references |
| Benjamin Moore | `import-benjamin-moore.mjs` | Normalizes the existing local BM file — it already had correct, current fan-deck codes (verified). No fetch. | ✅ current |
| Behr | `import-behr.mjs` | Behr first-party AEM color-detail index (production site source) | ✅ codes + RGB/hex + LRV + archive state |
| PPG | `import-ppg.mjs` | ppgpaints.com is a Webflow SPA; no public color JSON found. | ⛔ stub (name/hex only) |

Behr is imported from the same first-party index that powers its current
color-detail pages. The importer rejects duplicate codes, malformed rows,
RGB/hex disagreement, invalid LRV values, and incomplete responses before
replacing the local catalog. Behr states that archived colors remain
orderable online or at The Home Depot, so both current and archived colors
stay eligible for matching.

PPG remains intentionally **unscraped** because no source has been confirmed
to provide authoritative codes and color values. Its existing
`{name,hex,brand}` JSON stays untouched and the app falls back to the
brand-prefixed name (see `purchaseLabel`).

## Matching and purchasing

The December 14, 2026 refresh checks 2,496 Lowe’s codes. The default finds
the nearest current color per swatch by CIEDE2000. At ΔE 3 or higher, an
outside alternative appears only if it has a manufacturer code and improves
on the Lowe’s result. The strict Lowe’s option keeps both choices on that wall.
Tricorn Black uses HGSW6258 in Lowe’s recipes. The white remains untinted.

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
npm run test:paint         # import, matching, code search, card and metadata tests
npm run paints:behr        # rebuilds public/paints/behr/colors.json
```

Re-run whenever you want to refresh against the manufacturer feed.

## Adding a brand importer

1. Find the brand's color feed (browser devtools → Network while using
   their official color tool; look for the JSON request).
2. Copy `import-sherwin.mjs`, swap `SOURCE`, `BRAND`, `RETAILER`, and
   the `normalize()` field mapping. Keep the de-dupe-by-code and the
   `available` flag (map the brand's discontinued/archived marker).
3. Add an `npm run paints:<brand>` script in `package.json`.
4. Flip the table above to ✅.
