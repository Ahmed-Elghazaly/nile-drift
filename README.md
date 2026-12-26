# Message from the Nile

**[Open the live site](https://ahmed-elghazaly.github.io/nile-drift/)**

**Throw a message in a bottle off the Nile delta and watch where it goes.** Every day of its trip uses the real ocean
currents, waves and winds of that day, from 1993 to 2021. Throw hundreds at once to see what is likely, not just one
guess, and watch them spread across the sea and wash up on the coasts of Egypt, Israel, Lebanon and beyond. Then
race the same model against real drifting buoys and see how far off it is.

It runs entirely in the browser: no server, no API keys, no tracking.

| 1 000 glass bottles from the Damietta mouth, day 29 of 90 | Where they washed up                          |
| --------------------------------------------------------- | --------------------------------------------- |
| ![The map part way through a trip](docs/images/hero.jpg)  | ![The results panel](docs/images/results.jpg) |

| The model (dashed) against a real buoy that lost its sea anchor | How sure the model is, from 2 253 tests on real buoys | On a phone                      |
| --------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------- |
| ![A real buoy and the model](docs/images/buoy.jpg)              | ![The accuracy section](docs/images/accuracy.jpg)     | ![Phone](docs/images/phone.jpg) |

_Screenshots are real renders of the production build in headless Chromium (`scripts/screenshots.ts`)._

---

## Contents

- [What it does](#what-it-does)
- [The finding](#the-finding)
- [How it works, in one minute](#how-it-works-in-one-minute)
- [How accurate is it?](#how-accurate-is-it)
- [Quick start](#quick-start)
- [Project layout](#project-layout)
- [Testing](#testing)
- [Data and licences](#data-and-licences)
- [Known limits](#known-limits)
- [Deploying](#deploying)

## What it does

- **Real ocean, real days.** Pick the Rosetta or Damietta mouth (or tap anywhere on the sea), a date and how long to
  follow the bottles: 30 days to a year. Each day of the trip uses that day's surface current (GLORYS12), wave Stokes
  drift (WAVERYS) and wind (ERA5).
- **What floats matters.** A low-lying glass bottle, a plastic bottle riding high, a drifter buoy (the one setting
  checked against reality) or water alone. Each gets a wind factor with an honest range, not a single made-up number.
- **Hundreds of bottles, one best guess.** 100 to 1 000 bottles show the spread; the white one is the single best
  guess. The spread was matched to real buoys, so "half the bottles are within 80 km" means about that.
- **Where they wash up**, by country, with the median day of arrival, the first landfall, and a line on what usually
  happens to bottles thrown from that mouth in that month, from a 29-year study.
- **Live currents on the map.** The sea is shaded by current speed and moving streaks follow the day's current.
  Press play to watch the trip unfold; scrub with the slider.
- **Check it yourself.** Pick a real NOAA drifting buoy from the test set (never used to tune anything), start the
  model where and when it started, and compare the two tracks over 10 days.
- **Phone and keyboard friendly:** pinch to zoom, drag to pan, arrow keys and +/− on the map, Space to play.

## The finding

Most bottles come straight back. Over 1993 to 2021, three in four glass bottles thrown about 11 km off the Rosetta
mouth were on an Egyptian beach within a week, and two in three off Damietta. The wind and the waves push onto this
coast in every month of the year, while the current runs along it to the east. Winter is the season for long
voyages: thrown from Damietta in January, about a quarter end up in Israel and almost a tenth in Lebanon.
[docs/CLIMATOLOGY.md](docs/CLIMATOLOGY.md) has the month-by-month tables.

## How it works, in one minute

1. **Data.** ARCO-OCEAN (OGS) packages the GLORYS12 ocean reanalysis, the WAVERYS wave reanalysis and ERA5 winds on
   one 0.25° daily grid. `scripts/extract_arco.py` reads only the Mediterranean surface rows straight from its public
   S3 bucket with HTTP range requests on single compression blocks (checked bit for bit against whole-chunk decoding),
   and `scripts/pack_fields.py` packs them into 17 MB per year. [docs/DATA.md](docs/DATA.md)
2. **Model.** velocity = current + Stokes drift + wind factor × wind, integrated with fourth-order Runge-Kutta in
   one-hour steps; bilinear in space and linear in time between daily means. A bottle that reaches the Natural Earth
   coastline (1/120° raster) washes up there. [docs/MODEL.md](docs/MODEL.md)
3. **Uncertainty.** Each bottle but the best guess carries a slowly changing extra velocity (a "random flight",
   σ = 0.13 m/s, memory 2 days), chosen so that real buoys land inside the simulated cloud as often as they should.
4. **Wind on a bottle.** Worked out from the physics of floating objects (Wagner et al. 2022) for a horizontal
   cylinder, with the 10 m wind scaled to bottle height. [docs/WINDAGE.md](docs/WINDAGE.md)
5. **Engine.** TypeScript in a Web Worker (with an in-page fallback), Canvas 2D rendering, no runtime dependencies.
   A separate NumPy implementation of the same specification ran all the accuracy checks; the tests prove both agree
   to 0.1 mm over 60 days.

## How accurate is it?

Against **2 253 ten-day stretches of 61 real undrogued buoys** that were never used to choose any setting
([docs/ACCURACY.md](docs/ACCURACY.md)):

| After   | Model's typical miss (median) | How far the buoy typically moved | Real buoy inside the cloud's 50 % / 90 % circle |
| ------- | ----------------------------: | -------------------------------: | ----------------------------------------------: |
| 1 day   |                         12 km |                            13 km |                                     50 % / 83 % |
| 3 days  |                         29 km |                            35 km |                                     54 % / 85 % |
| 10 days |                         70 km |                            80 km |                                     56 % / 87 % |

Read it honestly: the model beats "the buoy stays put" at every lead, but only by 12 to 15 %. Daily averages on a
25 km grid can't follow one object exactly for more than a day or two, and no model built on them can. What the
model does well is the spread: the cloud of bottles is the right size (ideal: 50 % and 90 %). That's why the app throws
hundreds of bottles and leads with the shares, not with the white bottle's track.

Also checked:

- **Two implementations agree.** The TypeScript engine and the NumPy reference agree to 1e-12 on field samples,
  exactly on land look-ups, and to 1e-9 degrees (0.1 mm) over a 60-day track in double precision.
- **Data integrity.** Range-read extraction is bit-identical to full decoding; every packed value is within half a
  quantisation step (0.1 mm/s) of the original on all 29 years; shipped files match SHA-256 hashes in the manifest.
- **Beaching near the delta.** Of 6 bottle-like (undrogued) buoys that came within about 40 km of the delta, 4 ran
  aground within 30 days, all in Egypt, and the model's most likely coast was Egypt for all four. But the model also
  beaches too readily for buoys that in fact stayed at sea, so the app's Egypt shares are an upper end.

Not checked: real bottles (the glass and plastic factors are physics estimates), drift beyond 10 days against
buoys, years before 2000 (no hourly buoys there), and real phones, Safari and Firefox.

## Quick start

```bash
nvm use            # Node 22 (see .nvmrc; Node 20.19+ works)
npm install
npm run dev        # http://localhost:5173
```

The repository ships 2017 and 2018 (the years with the most buoys near Egypt). To offer other years, build them from
the source with the Python scripts in `scripts/` ([docs/DATA.md](docs/DATA.md#rebuilding-everything)) and copy the
`.ndf` files and `manifest.json` into `public/data/fields`; the app offers whatever years the manifest lists.

## Project layout

```
src/
  core/            the model, with no DOM: fields.ts (packed data + sampling), land.ts (coast raster),
                   model.ts (RK4, random flight, beaching), windage.ts (bottle physics), stats.ts, random.ts, dates.ts
  app/             App.ts (the page), engine.ts (data + runs), client.ts + ../worker.ts (Web Worker), presets.ts,
                   season.ts (the 29-year study's line), accuracyView.ts
  render/          MapView.ts (canvas map, streaks, bottles), view.ts (projection maths), outlines.ts, palette.ts
  data/            load.ts (fetch, unwrap, gunzip), countries.json
public/data/       manifest.json, fields/2017.ndf, fields/2018.ndf, land.bin, outlines.json, buoys.json
scripts/           extract_arco.py, check_extract.py, pack_fields.py, check_pack.py, build_land.py, get_drifters.py,
                   reference_model.py, validate.py, delta_check.py, climatology.py, bundle_data.py,
                   make_fixtures.py, report.py, screenshots.ts
docs/              MODEL.md, DATA.md, ACCURACY.md, WINDAGE.md, CLIMATOLOGY.md, and their JSON results
tests/ e2e/        Vitest unit tests (with fixtures from the reference model) and Playwright browser tests
```

## Testing

```bash
npm run check      # types, lint, formatting, 50 unit tests
npm run coverage   # the same with coverage
npm run test:e2e   # builds, serves, and runs 14 Playwright tests at desktop and phone sizes
```

The unit tests run on the real shipped data: checksums, value ranges, the eastward current off the delta, agreement
with the NumPy reference model (`tests/fixtures/reference.json`), exact displacements in uniform flow, beaching to
within one bisection, the random walk's and random flight's spread against their formulas, the bottle physics against
hand calculations, the land raster at known places, and the release points being at sea about 11 km out.
The browser tests check that the page loads with no errors and no outside requests, runs in the worker, throws
bottles, scrubs the trip, handles taps on sea and land, races a real buoy, shows the accuracy figures, fits a
phone screen, and that the build for Claude's page viewer runs inside a sandboxed frame (falling back from the worker
to the page). Set `CHROMIUM_PATH` to use an installed Chromium.

## Data and licences

Code: MIT ([LICENSE](LICENSE)). Data: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

- Ocean currents (GLORYS12) and waves (WAVERYS): generated using E.U. Copernicus Marine Service Information.
- Winds: contains modified Copernicus Climate Change Service information (ERA5).
- All three as packaged in ARCO-OCEAN by OGS, CC BY 4.0.
- Drifters: NOAA Global Drifter Program (U.S. Government work).
- Coastlines and borders: Natural Earth, public domain. Country names and borders follow Natural Earth's default view.

## Known limits

- **Resolution.** 0.25° (about 25 km) and daily means: small eddies, the daily sea breeze, tides and surf-zone
  processes are missing. The nearest model ocean cell can be 10 to 25 km from the real shore.
- **A touch is a landing.** A bottle that reaches the coast stays; real litter is sometimes washed off again.
- **Bottle wind factors are estimates** from physics with stated assumptions, not measurements.
- **Two years ship with the app** (2017 and 2018); the rest have to be built (469 MB for all of 1993 to mid-2021).
- **Not tried on real phones, Safari or Firefox.** Only Chromium at desktop and phone sizes has been run.

## Deploying

`npm run build` writes a static site to `dist/` that works at any path. `.github/workflows/pages.yml` deploys it to
GitHub Pages; `.github/workflows/ci.yml` runs all checks and the browser tests. `npm run build:artifact` makes the
single-folder version used for Claude's page viewer (binary files wrapped as JSON, because that host only serves
text beside the page).
