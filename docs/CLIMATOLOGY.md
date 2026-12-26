# Where do bottles from the Nile end up? 1993 to 2021

The app shows one trip at a time. This study asks the general question: if you threw a glass bottle off a Nile
mouth on any day in the last three decades, where would it most likely land?

## Method

`scripts/climatology.py`, with exactly the model and settings the app uses for a glass bottle:

- **Where:** about 11 km off each mouth (Rosetta 31.600° N, 30.366° E; Damietta 31.630° N, 31.845° E).
- **When:** the 1st of every month from January 1993 to March 2021: 339 starts per mouth.
- **What:** 20 glass bottles per start (wind factor drawn from 0.6 to 2.5 %, full Stokes drift, the random flight
  matched to real drifters), followed for 90 days. 6 780 bottles per mouth.
- **Data:** all 29 packed years (docs/DATA.md).

## Results

### Rosetta mouth: washed up within 90 d 99.9 %, within 7 d 73.8 %, in Egypt 91.3 % (within 7 d 73.8 %)

| Month thrown | Ashore within a week | Median days to shore | Egypt | Israel | Lebanon | Other |
| ------------ | -------------------: | -------------------: | ----: | -----: | ------: | ----: |
| Jan          |                 58 % |                  4.0 |  74 % |   11 % |     6 % |   8 % |
| Feb          |                 63 % |                  3.3 |  83 % |    7 % |     6 % |   5 % |
| Mar          |                 69 % |                  3.2 |  89 % |    7 % |     1 % |   2 % |
| Apr          |                 70 % |                  2.6 |  95 % |    2 % |     0 % |   2 % |
| May          |                 75 % |                  3.1 |  97 % |    2 % |     0 % |   1 % |
| Jun          |                 81 % |                  2.4 |  97 % |    2 % |     0 % |   1 % |
| Jul          |                 85 % |                  1.8 |  94 % |    3 % |     1 % |   2 % |
| Aug          |                 85 % |                  2.0 |  95 % |    3 % |     1 % |   1 % |
| Sep          |                 87 % |                  1.6 | 100 % |    0 % |     0 % |   0 % |
| Oct          |                 81 % |                  2.2 |  98 % |    1 % |     0 % |   1 % |
| Nov          |                 72 % |                  3.0 |  94 % |    1 % |     2 % |   2 % |
| Dec          |                 60 % |                  4.5 |  80 % |   11 % |     3 % |   6 % |

### Damietta mouth: washed up within 90 d 99.9 %, within 7 d 66.5 %, in Egypt 82.2 % (within 7 d 65.1 %)

| Month thrown | Ashore within a week | Median days to shore | Egypt | Israel | Lebanon | Other |
| ------------ | -------------------: | -------------------: | ----: | -----: | ------: | ----: |
| Jan          |                 48 % |                  7.2 |  57 % |   23 % |     9 % |  11 % |
| Feb          |                 58 % |                  5.2 |  67 % |   20 % |     6 % |   7 % |
| Mar          |                 58 % |                  5.0 |  78 % |   14 % |     2 % |   5 % |
| Apr          |                 68 % |                  3.8 |  87 % |    9 % |     0 % |   4 % |
| May          |                 68 % |                  3.5 |  91 % |    4 % |     0 % |   4 % |
| Jun          |                 77 % |                  3.3 |  92 % |    5 % |     0 % |   3 % |
| Jul          |                 77 % |                  3.5 |  84 % |    9 % |     1 % |   6 % |
| Aug          |                 66 % |                  4.3 |  79 % |   13 % |     1 % |   7 % |
| Sep          |                 76 % |                  3.6 |  95 % |    2 % |     0 % |   3 % |
| Oct          |                 75 % |                  2.7 |  97 % |    2 % |     0 % |   1 % |
| Nov          |                 70 % |                  3.4 |  89 % |    4 % |     1 % |   5 % |
| Dec          |                 59 % |                  4.4 |  71 % |   15 % |     5 % |   8 % |

"Other" is everywhere else: mostly Palestine (the Gaza coast), Syria, Turkey and Cyprus, in that order.

## What it means

**Most bottles come straight back.** Off the Rosetta mouth, three in four glass bottles are back on an Egyptian
beach within a week; off Damietta, two in three. The reason is in the data at the release points (1993 to 2021
averages, from the same packed fields):

| At the release points, average over 1993 to 2021 | Rosetta                                                                         | Damietta                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------- | ----------------------------------------- |
| Wind (10 m)                                      | from the north-west in every month; onshore part 0.8 m/s (Jan) to 3.1 m/s (Sep) | the same; 0.5 m/s (Jan) to 3.1 m/s (Sep)  |
| Wave Stokes drift                                | onshore in every month, 1.7 cm/s (Jan) to 3.6 cm/s (Jul)                        | onshore, 1.3 to 3.0 cm/s                  |
| Ocean current                                    | eastward in every month, 1 to 11 cm/s                                           | eastward, 5 to 21 cm/s, strongest in July |

The wind and the waves push a floating bottle onto the coast all year; the current carries it along the coast to the
east. So a bottle drifts east and ashore, and the stronger the onshore push, the sooner it lands: from June to
October, half the Rosetta bottles are ashore within about two days.

**Winter is the season for long voyages.** In December and January the onshore wind is weakest (under 1 m/s on
average) and more variable, so the eastward current has time to carry bottles along the coast. Then about a quarter
of the Damietta bottles end up in Israel and almost a tenth in Lebanon.

**Hardly anything leaves the eastern corner.** After 90 days, 99.9 % of the bottles from both mouths have washed up
and none has left the map through Gibraltar. In this model, the coast of the south-eastern Levantine catches almost
everything before the currents can carry it west or north.

## How much to trust it

- The beaching rule (a touch is a landing) and the delta drifter check (docs/ACCURACY.md) both point the same way:
  the model, if anything, washes bottles ashore too readily near this coast. Treat the "within a week" numbers as an
  upper end.
- The ranking of coasts (Egypt first, then Israel, Lebanon, Gaza) agrees with what the four bottle-like drifters
  near the delta really did, and with where real drifters ended (docs/delta-drifters.json), but that is a small
  sample.
- Glass bottle wind factors are a physics estimate, not a measurement (docs/WINDAGE.md).
