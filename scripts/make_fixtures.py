"""Fixtures the TypeScript tests must reproduce, made with the NumPy reference model
from the bundled data in public/data.

Usage: python -I scripts/make_fixtures.py
"""
import json, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reference_model as M  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "public", "data")
fields = M.Fields(os.path.join(DATA, "fields"), [2017, 2018])
land = M.Land(os.path.join(DATA, "land.bin"))
rng = np.random.default_rng(42)

# 1. Field samples at random sea points and times.
n = 400
lon = rng.uniform(-6, 42, n); lat = rng.uniform(30, 47, n)
t = rng.uniform(fields.day0, fields.day0 + fields.ndays, n)
s = fields.sample(lon, lat, t)
samples = [dict(lon=float(lon[i]), lat=float(lat[i]), t=float(t[i]), v=[float(x) for x in s[:, i]]) for i in range(n)]

# 2. Land raster look-ups, including points right next to the coast.
pts = [(float(a), float(b)) for a, b in zip(rng.uniform(-6, 42, 3000), rng.uniform(30, 47, 3000))]
land_pts = [dict(lon=a, lat=b, code=int(land.at(np.array([a]), np.array([b]))[0])) for a, b in pts]

# 3. Whole trajectories: several releases and settings, 60 days, positions every day.
runs = []
cases = [
    ("rosetta glass", 30.366, 31.53, "2017-03-01", 0.0157, 1.0),
    ("damietta water", 31.845, 31.56, "2017-07-15", 0.0, 0.0),
    ("damietta plastic", 31.845, 31.56, "2017-11-02", 0.08, 1.0),
    ("off Crete", 25.0, 34.6, "2018-01-20", 0.005, 0.5),
    ("Levant coast", 34.6, 32.6, "2018-05-05", 0.02, 1.0),
    ("Aegean", 25.3, 39.2, "2018-09-10", 0.01, 1.0),
]
import datetime as dt
for name, lo, la, date, wind, stokes in cases:
    t0 = (dt.date.fromisoformat(date) - dt.date(1993, 1, 1)).days
    rec, state = M.run(fields, land, [lo], [la], float(t0), 60, wind=wind, stokes=stokes)
    runs.append(dict(name=name, lon=lo, lat=la, start=t0, days=60, wind=wind, stokes=stokes,
                     track=[[float(rec[k, 0, 0]), float(rec[k, 1, 0])] for k in range(rec.shape[0])],
                     state=int(state[0])))
    print(name, "state", int(state[0]), "end", rec[-1, :, 0])

json.dump(dict(samples=samples, land=land_pts, runs=runs), open(os.path.join(ROOT, "tests", "fixtures", "reference.json"), "w"))
print("wrote fixtures")
