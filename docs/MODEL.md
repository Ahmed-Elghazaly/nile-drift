# The drift model

This is the written specification. `src/core/model.ts` (the app) and `scripts/reference_model.py` /
`scripts/validate.py` (NumPy, used for the accuracy checks) were each written from it, and
`tests/reference.test.ts` checks that they agree: same field values to 1e-12, same land look-ups, and the same
60-day tracks to 1e-9 degrees (about 0.1 mm) when both run in double precision.

## State and time

- A bottle is a point (longitude, latitude) in degrees on a sphere of radius R = 6 371 000 m.
- Time t is a fractional day index: days since 1993-01-01 00:00 UTC.
- The bottle is at sea, washed up (beached) or has left the map. Once it stops it stays where it stopped.

## Velocity

```
u = uo + s · usd + w · u10
v = vo + s · vsd + w · v10
```

| Symbol   | Meaning                                                        | Source                            |
| -------- | -------------------------------------------------------------- | --------------------------------- |
| uo, vo   | ocean current at 0.494 m depth (eastward, northward), m/s      | GLORYS12 reanalysis, daily mean   |
| usd, vsd | surface Stokes drift from waves, m/s                           | WAVERYS reanalysis, daily mean    |
| u10, v10 | wind at 10 m, m/s                                              | ERA5 reanalysis, daily mean       |
| s        | Stokes factor (1 for bottles; 0.5 fitted for drifters)         | docs/ACCURACY.md                  |
| w        | wind factor (a fraction, e.g. 0.016 = 1.6 % of the wind speed) | docs/WINDAGE.md, docs/ACCURACY.md |

All three sources come regridded to the same 0.25 degree grid in ARCO-OCEAN (docs/DATA.md).

### Sampling the fields

- **Space:** bilinear between the four grid nodes around the point. Node (i, j) is at
  (−6 + 0.25 i, 30 + 0.25 j). The cell index is clamped to the grid; the fractions to [0, 1].
- **Time:** each daily mean belongs to noon UTC of its day (t = k + 0.5 for day k). Between two noons the value is
  linear in time. Before the first noon or after the last noon of the loaded data the nearest day is used.
- **Values:** stored as int16 × a float32 scale (docs/DATA.md). The product is taken in double precision before
  interpolation.
- **On land:** ocean values are only defined over the model's own sea. Its land cells were filled by repeatedly
  averaging their wet neighbours, so a bottle near the real coastline (which is much finer than the 25 km grid) still
  feels the nearby sea's current instead of a dead stop. Winds are defined everywhere.

## Stepping

Classic fourth-order Runge-Kutta with dt = 3600 s on

```
dλ/dt = u / (R cos φ) · 180/π      dφ/dt = v / R · 180/π
```

with stage times t, t + dt/2, t + dt/2, t + dt (in days: t + dt/86400 · {0, ½, ½, 1}).

### Unresolved motion (the spread of the bottle cloud)

The fields are daily averages on a 25 km grid, so they miss small eddies, the hour-to-hour wind and much else. To show
how sure the prediction is, every bottle except bottle 0 (the "best guess") carries an extra velocity (u′, v′):

- It starts from a normal distribution with standard deviation σ per direction.
- In each step the bottle first moves by (u′, v′) · dt on top of the Runge-Kutta step (metres converted with the
  bottle's latitude at the start of the step).
- Then u′ ← a u′ + σ √(1 − a²) N(0, 1), with a = exp(−dt / T), and the same for v′.

This is a "random flight" (an Ornstein-Uhlenbeck velocity), the first-order stochastic model of Lagrangian
dispersion. Its position spread grows in proportion to time for t ≪ T and as a random walk for t ≫ T. σ and T were
chosen so that real drifters fall inside the circle holding 50 % (90 %) of the simulated bottles 50 % (90 %) of the
time (docs/ACCURACY.md). A plain random walk (diffusivity K) is also implemented and was tested; it can't match
both short and long leads at once.

Each bottle also draws its own wind factor uniformly from the range of its kind; bottle 0 gets the middle value.

Random numbers come from xoshiro128\*\* seeded through splitmix32, so a run repeats exactly.

## Coast and map edge

- **Land** is a 1/120 degree raster of Natural Earth 10m country polygons (a cell is land if its centre is inside a
  country). Lakes and lagoons inside a country count as land.
- After each step: if the new position is outside 6 W–42 E, 30–47 N the bottle has **left the map** (in practice
  through the Strait of Gibraltar).
- Otherwise, if the new position is on land, the bottle **washes up**. Its resting place is found by 12 bisections
  along the straight line from the old to the new position (always ending on the land side), and it is assigned to
  the country of that land cell. Its end time is t + (bisection fraction) · dt.
- A release on land is counted as washed up at once.

There is no "washing off" again: a bottle that touches the coast stays. Field studies of litter show some objects
refloat; this model does not try to.

## Output

Positions every 6 hours (frames), each bottle's fate, end time, coast country, wind factor and path length. The page
summarises them (`src/core/stats.ts`): shares by country, first and median landfall, and the radius around the cloud's
centre that holds 50 % and 90 % of the bottles still at sea.
