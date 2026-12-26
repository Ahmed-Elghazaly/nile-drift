"""Where do glass bottles thrown off the Nile mouths end up? Every month, 1993-2021.

Usage: python -I scripts/climatology.py FIELDS_DIR LAND_BIN ACCURACY_JSON OUT_JSON

For each mouth, 20 glass bottles go in on the 1st of every month from January 1993 to
March 2021 (the last start that still has 90 days of data), with the settings the app
uses: wind factor drawn from the glass-bottle range, full Stokes drift, and the random
flight chosen against real drifters. Each is followed for 90 days.
"""
import datetime as dt, json, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reference_model as M  # noqa: E402
import validate as V  # noqa: E402

FIELDS, LAND, ACC, OUT = sys.argv[1:5]
acc = json.load(open(ACC))["chosen"]
SIGMA, T_DAYS = acc["flight_sigma_m_per_s"], acc["flight_T_days"]
GLASS = (0.006236443211949547, 0.025217769447582472)  # src/core/windage.ts GLASS_BOTTLE
MOUTHS = {"rosetta": (30.366, 31.6), "damietta": (31.845, 31.63)}  # src/app/presets.ts
PER = 20
DAYS = 90
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
names = [c["name"] for c in json.load(open(os.path.join(ROOT, "src", "data", "countries.json")))]
EGYPT = names.index("Egypt") + 1

fields = M.Fields(FIELDS, list(range(1993, 2022)))
land = M.Land(LAND)
starts = []
d = dt.date(1993, 1, 1)
while d <= dt.date(2021, 3, 1):
    starts.append(d)
    d = dt.date(d.year + (d.month == 12), d.month % 12 + 1, 1)
rng = np.random.default_rng(2021)
out = {"settings": dict(bottles_per_start=PER, days=DAYS, wind=list(GLASS), stokes=1.0, sigma=SIGMA, T_days=T_DAYS,
                        starts=f"{starts[0]} to {starts[-1]}, 1st of each month", n_starts=len(starts)), "mouths": {}}
for key, (lo, la) in MOUTHS.items():
    n = len(starts) * PER
    t0 = np.repeat([(s - dt.date(1993, 1, 1)).days for s in starts], PER).astype(float)
    # One wind factor per bottle, as in the app. run_multi takes one factor, so we run
    # per wind-factor bin (10 bins across the range) to keep it vectorised.
    wind = rng.uniform(*GLASS, n)
    bins = np.minimum((wind - GLASS[0]) / (GLASS[1] - GLASS[0]) * 10, 9).astype(int)
    fate = np.zeros(n, np.int8); end = np.full(n, np.nan); code = np.zeros(n, np.uint8)
    for b in range(10):
        m = bins == b
        mid = GLASS[0] + (b + 0.5) / 10 * (GLASS[1] - GLASS[0])
        rec, st = V.run_multi(fields, land, np.full(m.sum(), lo), np.full(m.sum(), la), t0[m], mid, 1.0, 0.0,
                              100 + b, sigma=SIGMA, T_days=T_DAYS, days=DAYS)
        fate[m] = st; end[m] = V.run_multi.end_days
        code[m] = land.at(rec[-1, 0], rec[-1, 1])
        print(key, "bin", b, flush=True)
    month = np.repeat([s.month for s in starts], PER)
    res = {}
    for mo in range(1, 13):
        k = month == mo
        beached = fate[k] == 1
        within7 = beached & (end[k] <= 7)
        cc = {}
        for c in np.unique(code[k][beached]):
            cc[names[c - 1]] = float(((code[k] == c) & beached).sum() / k.sum())
        res[mo] = dict(n=int(k.sum()), beached=float(beached.mean()), within7=float(within7.mean()),
                       left=float((fate[k] == 2).mean()), at_sea=float((fate[k] == 0).mean()),
                       median_days=float(np.nanmedian(end[k][beached])) if beached.any() else None,
                       countries=dict(sorted(cc.items(), key=lambda kv: -kv[1])))
    allb = fate == 1
    egypt = allb & (code == EGYPT)
    out["mouths"][key] = dict(by_month=res, all=dict(beached=float(allb.mean()), within7=float((allb & (end <= 7)).mean()),
                                                    egypt=float(egypt.mean()), egypt_within7=float((egypt & (end <= 7)).mean())))
json.dump(out, open(OUT, "w"), indent=1)
print("done")
