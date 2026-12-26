# How accurate is it?

Short answer: as accurate as daily, 25 km ocean data allow, and no more. Followed against **2 253 ten-day stretches
of 61 real drifting buoys that were never used to tune anything**, the model's position is typically (median)
**12 km off after 1 day, 29 km after 3 days and 70 km after 10 days**. That beats the simplest possible forecast,
"the buoy stays where it is", at every lead, but only by 12 to 15 %. The spread of the bottle cloud, on the other
hand, is honest: the circle that holds half of the simulated bottles holds the real buoy 50 to 58 % of the time.

So the app is good at "where do bottles from here tend to go, and how sure is that", and it cannot follow one
particular bottle for more than a day or two. The page says so.

All numbers below come from `docs/accuracy.json`, written by `scripts/validate.py`, and are printed into this page
by `scripts/report.py`.

## The real data

The NOAA Global Drifter Program's hourly dataset (v2.01.1) has 941 000 hourly positions of drifters inside the model
domain between 2000 and June 2021 (docs/DATA.md). A drifter is a 35 to 40 cm surface float with a "holey sock"
drogue (sea anchor) at 15 m. With the drogue, it follows the water at 15 m. Many lose it; **undrogued** drifters are
the closest real stand-in for a floating bottle, so they are the main test.

**Stretches.** A 10-day stretch starts at 00:00 UTC every 2 days along each drifter, wherever the record has no gap
for the next 10 days, stays inside the domain, keeps the same drogue state throughout, and starts at sea in the
land raster.

**Fit and test halves.** Drifters (not stretches) are split in two by a hash of their ID. The wind and Stokes
factors and the spread were chosen on the **fit** half. Every number in the "test" tables comes from the other half.

| Group          | Stretches | Drifters |
| -------------- | --------: | -------: |
| undrogued/fit  |     1,559 |       56 |
| undrogued/test |     2,253 |       61 |
| drogued/fit    |     6,531 |      149 |
| drogued/test   |     5,450 |      126 |

**Measures.** Separation: the great-circle distance between the real and the simulated position, at 1, 2, 3, 5, 7
and 10 days. Skill: the Liu & Weisberg (2011) skill score with n = 1, which divides the summed separations by the
summed length of the real track, so it is fair to fast and slow drifters alike (1 is perfect; 0 means the
separation is as large as the distance travelled).

## The path: undrogued drifters (test half)

Median separation in km (mean in brackets):

| Model                                     |         1 d |         2 d |         3 d |         5 d |         7 d |        10 d | Skill 3 d | Skill 10 d |
| ----------------------------------------- | ----------: | ----------: | ----------: | ----------: | ----------: | ----------: | --------: | ---------: |
| stays put (baseline)                      | 13.4 (16.0) | 24.8 (29.6) | 34.5 (41.2) | 50.1 (60.3) | 63.3 (76.3) | 79.6 (97.4) |      0.35 |       0.49 |
| current only                              | 12.1 (14.3) | 22.5 (26.4) | 30.9 (36.7) | 45.7 (54.4) | 58.1 (69.7) | 74.4 (90.2) |      0.41 |       0.52 |
| current + Stokes                          | 11.5 (13.6) | 21.2 (25.0) | 29.5 (34.8) | 42.9 (51.6) | 54.7 (65.6) | 71.2 (84.4) |      0.43 |       0.54 |
| chosen                                    | 11.7 (13.7) | 21.3 (25.0) | 29.4 (34.8) | 43.4 (51.6) | 54.9 (65.7) | 69.8 (84.2) |      0.43 |       0.54 |
| current + wind (no Stokes, same factor)   | 12.0 (14.0) | 21.8 (25.6) | 29.9 (35.5) | 43.6 (52.7) | 55.8 (67.3) | 70.7 (86.7) |      0.42 |       0.54 |
| chosen, eastern basin (start east of 25E) | 13.6 (14.8) | 25.0 (26.7) | 33.6 (37.3) | 49.0 (53.8) | 60.3 (68.2) | 80.4 (88.4) |      0.42 |       0.54 |

- "Stays put" is the baseline: the separation is simply how far the drifter moved.
- "Chosen" is half the Stokes drift plus 0.5 % of the wind, chosen on the fit half (below). On the test half it
  is no better than full Stokes drift with no extra wind, which means the data can't tell these apart. Both beat the
  current alone, so waves and wind clearly matter for something floating.
- In the eastern basin, where the Nile bottles go, the errors are about 15 % larger than the Mediterranean average.

## The path: drogued drifters (test half)

These follow the water at 15 m, which the model doesn't have (its current is at 0.5 m), so this is a harder and less
relevant test. The current alone does best; adding waves or wind, which push only the surface, makes it worse, as
it should.

| Model                                     |         1 d |         2 d |         3 d |         5 d |         7 d |         10 d | Skill 3 d | Skill 10 d |
| ----------------------------------------- | ----------: | ----------: | ----------: | ----------: | ----------: | -----------: | --------: | ---------: |
| stays put (baseline)                      | 13.2 (16.0) | 24.4 (29.5) | 34.4 (41.0) | 50.2 (59.7) | 61.9 (75.0) |  78.1 (94.3) |      0.30 |       0.45 |
| current only                              | 12.9 (15.2) | 23.9 (28.2) | 33.7 (39.3) | 50.9 (58.3) | 65.1 (74.4) |  82.5 (94.5) |      0.33 |       0.44 |
| current + Stokes                          | 13.9 (16.2) | 26.1 (30.1) | 37.1 (42.1) | 56.4 (62.7) | 71.8 (80.0) | 91.2 (102.7) |      0.30 |       0.40 |
| chosen                                    | 13.7 (16.0) | 25.7 (29.7) | 36.7 (41.6) | 55.5 (62.0) | 70.7 (79.1) | 90.3 (101.6) |      0.30 |       0.40 |
| current + wind (no Stokes, same factor)   | 13.2 (15.4) | 24.5 (28.6) | 34.6 (40.0) | 52.5 (59.4) | 66.5 (75.8) |  85.1 (96.7) |      0.32 |       0.43 |
| chosen, eastern basin (start east of 25E) | 15.6 (17.7) | 29.0 (32.7) | 40.8 (45.5) | 59.7 (67.0) | 74.9 (83.9) | 93.7 (107.2) |      0.28 |       0.40 |

## Choosing the wind and Stokes factors (fit half only)

Mean 3-day separation (km) of undrogued drifters on the fit half, for each combination:

| Stokes \ wind |   0 % | 0.25 % | 0.5 % | 0.75 % |   1 % | 1.25 % | 1.5 % |   2 % |   3 % |   4 % |
| ------------- | ----: | -----: | ----: | -----: | ----: | -----: | ----: | ----: | ----: | ----: |
| 0             | 37.00 |  36.32 | 35.81 |  35.46 | 35.30 |  35.35 | 35.59 | 36.67 | 40.69 | 46.35 |
| 0.5           | 35.49 |  35.17 | 35.04 |  35.11 | 35.39 |  35.86 | 36.51 | 38.28 | 43.32 | 49.36 |
| 1             | 35.21 |  35.31 | 35.60 |  36.09 | 36.78 |  37.61 | 38.57 | 40.85 | 46.44 | 52.81 |
| 1.5           | 36.24 |  36.71 | 37.35 |  38.19 | 39.14 |  40.21 | 41.40 | 43.99 | 49.90 | 56.53 |

The valley is shallow and runs diagonally: a little more wind does the same as a little more Stokes drift, because
waves and wind go together. The minimum (35.04 km) is at Stokes 0.5 and wind 0.5 %.

## The spread of the bottle cloud

The model can't follow one bottle exactly, so the page throws hundreds, each with a slowly changing extra velocity
(docs/MODEL.md, "random flight"). The question is whether that cloud is the right size. For each stretch, 32
simulated bottles start at the drifter's position; we draw the circle around their centre that holds 50 % (and
90 %) of them and check whether the real drifter is inside. If the cloud is the right size, it should be inside 50 %
(and 90 %) of the time, at every lead.

**A plain random walk doesn't work.** Its spread grows like the square root of time, but the real misses grow almost
in proportion to time. Any diffusivity that is right at 1 day is far too small at 10 days (fit half; first number:
inside the 50 % circle, second: inside the 90 % circle):

| K (m²/s) |         1 d |         2 d |         3 d |         5 d |         7 d |        10 d |
| -------: | ----------: | ----------: | ----------: | ----------: | ----------: | ----------: |
|        0 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 |
|      100 | 0.13 / 0.35 | 0.09 / 0.26 | 0.07 / 0.22 | 0.06 / 0.21 | 0.07 / 0.22 | 0.08 / 0.25 |
|      300 | 0.33 / 0.64 | 0.24 / 0.52 | 0.19 / 0.48 | 0.18 / 0.45 | 0.18 / 0.45 | 0.18 / 0.48 |
|      600 | 0.50 / 0.81 | 0.39 / 0.71 | 0.35 / 0.67 | 0.29 / 0.64 | 0.30 / 0.63 | 0.29 / 0.61 |
|     1000 | 0.65 / 0.90 | 0.53 / 0.83 | 0.48 / 0.79 | 0.41 / 0.75 | 0.42 / 0.75 | 0.40 / 0.74 |
|     1500 | 0.75 / 0.95 | 0.62 / 0.90 | 0.58 / 0.88 | 0.53 / 0.84 | 0.50 / 0.83 | 0.48 / 0.80 |
|     2000 | 0.81 / 0.97 | 0.70 / 0.93 | 0.64 / 0.90 | 0.58 / 0.88 | 0.57 / 0.86 | 0.52 / 0.84 |
|     3000 | 0.89 / 0.99 | 0.79 / 0.97 | 0.74 / 0.95 | 0.68 / 0.94 | 0.64 / 0.91 | 0.60 / 0.89 |

**A random flight does.** Scan of the extra velocity's size σ and memory T (fit half; "badness" is the mean distance
from 0.50 and 0.90 over all leads):

| sigma (m/s) | T (days) |         1 d |         2 d |         3 d |         5 d |         7 d |        10 d | Badness |
| ----------: | -------: | ----------: | ----------: | ----------: | ----------: | ----------: | ----------: | ------: |
|         0.1 |        1 | 0.35 / 0.65 | 0.33 / 0.65 | 0.30 / 0.65 | 0.30 / 0.64 | 0.31 / 0.67 | 0.35 / 0.68 |   0.421 |
|         0.1 |        2 | 0.37 / 0.70 | 0.40 / 0.71 | 0.39 / 0.72 | 0.40 / 0.76 | 0.44 / 0.76 | 0.47 / 0.79 |   0.248 |
|         0.1 |        4 | 0.39 / 0.70 | 0.43 / 0.75 | 0.45 / 0.77 | 0.47 / 0.83 | 0.53 / 0.85 | 0.58 / 0.87 |   0.167 |
|        0.13 |        1 | 0.46 / 0.80 | 0.46 / 0.79 | 0.43 / 0.78 | 0.43 / 0.76 | 0.46 / 0.79 | 0.46 / 0.79 |   0.167 |
|        0.13 |        2 | 0.50 / 0.82 | 0.53 / 0.83 | 0.55 / 0.84 | 0.53 / 0.86 | 0.56 / 0.88 | 0.58 / 0.88 |   0.090 |
|        0.13 |        4 | 0.52 / 0.84 | 0.58 / 0.85 | 0.61 / 0.88 | 0.62 / 0.90 | 0.64 / 0.92 | 0.65 / 0.93 |   0.133 |
|        0.16 |        1 | 0.58 / 0.87 | 0.58 / 0.87 | 0.57 / 0.86 | 0.54 / 0.87 | 0.54 / 0.86 | 0.56 / 0.85 |   0.102 |
|        0.16 |        2 | 0.62 / 0.90 | 0.66 / 0.91 | 0.64 / 0.92 | 0.65 / 0.92 | 0.66 / 0.92 | 0.67 / 0.92 |   0.163 |
|        0.16 |        4 | 0.64 / 0.91 | 0.68 / 0.92 | 0.70 / 0.94 | 0.73 / 0.95 | 0.75 / 0.95 | 0.74 / 0.96 |   0.246 |

Chosen: σ = 0.13 m/s, T = 2 days. On the **test half**:

| Lead | Inside 50 % circle | Inside 90 % circle | Median 50 % radius | Median 90 % radius |
| ---- | -----------------: | -----------------: | -----------------: | -----------------: |
| 1 d  |               50 % |               83 % |              12 km |              21 km |
| 2 d  |               54 % |               84 % |              22 km |              40 km |
| 3 d  |               54 % |               85 % |              32 km |              57 km |
| 5 d  |               57 % |               87 % |              47 km |              84 km |
| 7 d  |               58 % |               87 % |              60 km |             107 km |
| 10 d |               56 % |               87 % |              76 km |             135 km |

The 50 % circle is very close to right (slightly too big from 2 days on). The 90 % circle is a little too small: 83 to
87 % instead of 90 %. In words, about one real drifter in eight ends up outside the area where the model puts nine
bottles in ten. These circles were drawn around the cloud's centre; the app's numbers ("half within 80 km of each
other's centre") use the same idea.

## Washing up: drifters near the Nile delta

Beaching is the part of a bottle's story that the separation tests above can't check. `scripts/delta_check.py`
looks at every drifter that came within roughly 40 km of the delta (29.5 to 32.6° E, 31.0 to 31.9° N, 2000 to 2021):
27 drifters. From the first hour each was inside, it compares what the drifter did in the next 30 days with 50
model bottles started at the same place and time (`docs/delta-drifters.json`).

| Drifters near the delta                                      | Undrogued | Drogued |
| ------------------------------------------------------------ | --------: | ------: |
| How many                                                     |         6 |      21 |
| Really ran aground within 30 days                            |         4 |       3 |
| Really stayed at sea for 30 days                             |         1 |      11 |
| Record ended for another reason                              |         1 |       7 |
| Model bottles washed up, where real ran aground              |      92 % |    79 % |
| Model bottles washed up, where real stayed at sea            |      86 % |    71 % |
| Model's top coast = the real one (of those that ran aground) |    4 of 4 |  2 of 3 |

For the undrogued drifters, the bottle-like ones, the model got the coast right every time (Egypt, all four). But
it washes things ashore too readily: it also put most bottles ashore for drifters that in reality stayed at sea.
Most of those were drogued, which the model doesn't represent well near this coast (it has no 15 m current), and the
undrogued sample is tiny. Read the app's beaching shares, above all for Egypt, as an upper end.

## What was not checked

- **No real bottle.** The glass and plastic wind factors are physics estimates (docs/WINDAGE.md). Only the drifter
  setting was checked against reality.
- **Beaching** beyond the 27 delta drifters above.
- **Drift longer than 10 days.** The separation tests stop at 10 days; the spread was calibrated to 10 days and is
  assumed to keep working beyond.
- **Years before 2000.** There are no hourly drifters in the Mediterranean before then in this dataset, so 1993 to
  1999 are used but untested.
- **The app on real phones, Safari and Firefox.** The automated tests run Chromium at desktop and phone sizes only.

## Agreement between the two implementations

The checks above ran on the NumPy reference model. The app runs the TypeScript engine. `tests/reference.test.ts`
shows they are the same model: field samples agree to 1e-12, every land look-up agrees, and a 60-day track through
real currents agrees to 1e-9 degrees (about 0.1 mm) in double precision, and to the float32 storage precision
(2e-6 degrees, 0.2 m) for six whole runs.

## References

- Liu, Y., and R. H. Weisberg (2011): Evaluation of trajectory modeling in different dynamic regions using normalized
  cumulative Lagrangian separation. J. Geophys. Res. 116, C09013, doi:10.1029/2010JC006837.
- Elipot, S., et al.: Hourly location, current velocity, and temperature collected from Global Drifter Program
  drifters world-wide. NOAA NCEI, doi:10.25921/x46c-3620.
- Lumpkin, R., and M. Pazos (2007): Measuring surface currents with Surface Velocity Program drifters. In Lagrangian
  Analysis and Prediction of Coastal and Ocean Dynamics, Cambridge University Press, 39-67.
