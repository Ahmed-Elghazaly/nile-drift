# Data

Everything the model uses is real, public data. Nothing is made up or tuned by hand. This page says where each
piece comes from, how it was turned into the files the app ships, and how to rebuild them.

## Sources

| What                        | Product                                                                                              | Resolution        | Licence                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------- |
| Ocean current at 0.494 m    | GLORYS12 global ocean physics reanalysis, E.U. Copernicus Marine Service, doi:10.48670/moi-00021     | 1/12°, daily mean | via ARCO-OCEAN, CC BY 4.0        |
| Wave Stokes drift (surface) | WAVERYS global ocean waves reanalysis, E.U. Copernicus Marine Service, doi:10.48670/moi-00022        | 1/5°, 3-hourly    | via ARCO-OCEAN, CC BY 4.0        |
| Wind at 10 m                | ERA5 reanalysis, Copernicus Climate Change Service (Hersbach et al. 2020), doi:10.24381/cds.adbb2d47 | 0.25°, hourly     | via ARCO-OCEAN, CC BY 4.0        |
| Drifting buoys              | NOAA Global Drifter Program hourly dataset v2.01.1 (Elipot et al.), doi:10.25921/x46c-3620           | hourly positions  | U.S. Government, no restrictions |
| Coastlines and countries    | Natural Earth 1:10m admin-0 countries (v5)                                                           | 1:10 000 000      | public domain                    |

All three fields come from **ARCO-OCEAN** (OGS, Istituto Nazionale di Oceanografia e di Geofisica Sperimentale;
Campanella et al. 2025; doi:10.5281/zenodo.17751608), which regrids them to one 0.25° grid and averages them per day.
It lives in the public AWS bucket `s3://ogs-arco-ocean` (`dataset/tres=1d/res=0p25/levels=10`, Zarr v2,
1 January 1993 to 30 June 2021). The drifters come from the NOAA Open Data Dissemination bucket
`s3://noaa-oar-hourly-gdp-pds` (`latest/gdp-v2.01.1.zarr`). Neither needs an account.

**Why these.** Copernicus Marine's own servers need a login, and NOAA's ERDDAP, HYCOM and NASA servers were not
reachable from the workspace this was built in. ARCO-OCEAN redistributes the same Copernicus reanalyses (CC BY 4.0),
already matched to ERA5, which is exactly what a drift model needs. The cost is resolution: 0.25° instead of
GLORYS12's native 1/12°, and daily means.

## Extraction: only the rows we need, checked bit for bit

ARCO-OCEAN stores each day of each variable as one Blosc-LZ4 chunk covering the whole globe (24 MB for the 10-level
current, 2 to 3 MB for the surface fields). We only need the surface level between 30 and 47° N.
`scripts/extract_arco.py` reads each chunk's Blosc header, works out which 64 kB blocks hold those latitude rows, and
fetches just those blocks with HTTP range requests, then unshuffles and LZ4-decodes them itself.

`scripts/check_extract.py` checks the block reader against decoding the whole chunk with numcodecs. It gives
identical output, bit for bit and NaNs included, for all six variables (run before the extraction, and again on
day 9000, 22 August 2017). The run fetched 10 408 days × 6 variables. Every batch was then checked for missing days
(none) and for the number of wet cells per day (constant for the currents; WAVERYS has 6 029 to 6 038 wet cells, a
few coastal cells that come and go).

Domain: 6° W to 42° E, 30° N to 47° N (193 × 69 grid nodes), the whole Mediterranean and the Black Sea.

## Packing: one file per year

`scripts/pack_fields.py` turns the extracted float32 arrays into `data/fields/YYYY.ndf` (format in the script's
docstring and in `src/core/fields.ts`):

1. **Land cells filled.** Ocean variables are NaN on the model's land. These cells are filled by repeatedly averaging
   their wet neighbours, so a bottle near the real (much finer) coastline feels the nearby sea.
2. **Unused nodes zeroed.** A grid node whose four neighbouring cells contain no sea at all in the 1/120° land raster
   can never affect a bottle at sea; it is stored as 0. That is 51 % of the grid.
3. **Quantised to int16:** 0.2 mm/s for currents and Stokes drift, 1 cm/s for wind. The worst rounding error is half
   a step: 0.1 mm/s, or 8.6 m a day of drift. `scripts/check_pack.py` decodes every packed year and checks every
   needed node against the extracted original (within half a step) and every other node (exactly 0).
4. **Day-to-day differences and byte planes**, then gzip. Both only help gzip; decoding undoes them exactly.

A year is 17 MB. All 29 files (1993 to mid-2021) are 469 MB. The file name ends in `.ndf`, not `.gz`, because some
web servers (Vite's preview, for one) would otherwise announce a `.gz` file as gzip-encoded, the browser would unpack
it, and the app would get different bytes than it expects. The loader also accepts either.

`data/fields/manifest.json` records, per year, the SHA-256 of the file and of its unpacked contents.
`tests/fields.test.ts` checks the shipped years against those hashes.

| Year shipped | File bytes | SHA-256 (file, first 16) | SHA-256 (contents, first 16) |
| ------------ | ---------: | ------------------------ | ---------------------------- |
| 2017         | 17 220 390 | c527697aa0d7314f         | 34e2f9b12d0a25fd             |
| 2018         | 17 258 480 | 3a943090c3543d23         | 99007558047963de             |

**Why only 2017 and 2018 ship with the app.** The full archive is 469 MB, too much for a demo page or a git
repository. These two years have the most real drifter data in the Levantine Sea (15 drifters, 41 600 hourly
positions in 2017), and two consecutive years let a bottle thrown in 2017 drift for a full year. The accuracy checks
and the 1993 to 2021 study used all years. To ship more, build them (below) and copy them into `public/data/fields`;
the app offers whatever years `manifest.json` lists.

## Land raster and outlines

`scripts/build_land.py` rasterises the Natural Earth 10m country polygons at 1/120° (about 0.9 km) over the domain:
each cell holds 0 for sea or 1 + a country index (48 countries and territories). It is stored as run lengths per row
(129 kB) and read by binary search (`src/core/land.ts`). The same polygons, simplified to 0.004° and clipped to the
domain, are drawn on the map (120 kB).

Names and borders are Natural Earth's "de facto" view. Lakes and lagoons count as land, so a bottle reaching Lake
Burullus or Lake Manzala is counted on the barrier beach in front of it. Very narrow straits (the Bosphorus) may be
closed at this resolution.

## Drifters

`scripts/get_drifters.py` selects the 481 GDP drifters whose first or last position lies in the Mediterranean box
and downloads their hourly records (1.52 million rows; 941 000 inside the domain between 2000, when the hourly
product starts here, and June 2021). It keeps position, velocity, error estimates and the drogue flag. A drifter's
15 m "holey sock" drogue (sea anchor) makes it follow the water below the surface; once lost, the drifter is a small
floating sphere, the closest real-world stand-in for a bottle.

## Rebuilding everything

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r scripts/requirements.txt

# Natural Earth (public domain)
mkdir -p work/ne/ne_10m_admin_0_countries work/land
curl -o work/ne/countries.zip https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip
unzip work/ne/countries.zip -d work/ne/ne_10m_admin_0_countries
python -I scripts/build_land.py work/ne work/land

# Fields: 10 408 days in batches of 100 (about 40 minutes with 4 batches running at once)
python -I scripts/check_extract.py
for ((s=0; s<10408; s+=100)); do python -I scripts/extract_arco.py $s $((s+100 > 10408 ? 10408 : s+100)); done
python -I scripts/pack_fields.py /tmp/work/fields work/land/land.bin work/packed 1993 2021
python -I scripts/check_pack.py /tmp/work/fields work/land/land.bin work/packed

# Drifters, checks and the study
python -I scripts/get_drifters.py work/drift
python -I scripts/validate.py work/drift/med_obs.npz work/packed work/land/land.bin docs/accuracy.json
python -I scripts/delta_check.py work/drift work/packed work/land/land.bin docs/accuracy.json docs/delta-drifters.json
python -I scripts/climatology.py work/packed work/land/land.bin docs/accuracy.json docs/climatology.json

# What the app ships, and the test fixtures
python -I scripts/bundle_data.py work/packed work/land work/drift/med_obs.npz 2017 2018
python -I scripts/make_fixtures.py
```

`scripts/extract_arco.py` writes its batches to `/tmp/work/fields`; change `out` in the script to put them elsewhere.
