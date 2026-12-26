"""Real drifters near the Nile delta: did they run aground, and does the model agree?

Usage: python -I scripts/delta_check.py DRIFTERS_DIR FIELDS_DIR LAND_BIN ACCURACY_JSON OUT_JSON

For every drifter whose track enters the box 29.5-32.6 E, 31.0-31.9 N (roughly the
first 40 km off the delta) between 2000 and May 2021, we take the first hour it is
inside as a start, and look at the next 30 days of the real record: whether the
drifter's last fix came within that time with GDP death code 1 ("ran aground"), and on
which country's coast. From the same start the model releases 50 bottles with the
drifter settings and the random flight, and we count how many of them wash up within
30 days, and where.
"""
import datetime as dt, json, os, sys
import numpy as np, xarray as xr

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reference_model as M  # noqa: E402
import validate as V  # noqa: E402

DRIFT, FIELDS, LAND, ACC, OUT = sys.argv[1:6]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
names = [c["name"] for c in json.load(open(os.path.join(ROOT, "src", "data", "countries.json")))]
acc = json.load(open(ACC))["chosen"]
o = np.load(os.path.join(DRIFT, "med_obs.npz"))
traj = xr.open_dataset(os.path.join(DRIFT, "med_traj.nc"), decode_times=False)
death = dict(zip(traj.id.values.tolist(), traj.typedeath.values.tolist()))
land = M.Land(LAND)
fields = M.Fields(FIELDS, list(range(2000, 2022)))
EPOCH = dt.datetime(1993, 1, 1, tzinfo=dt.timezone.utc).timestamp()


def coast_country(lon, lat):
    """Country of the nearest land cell (searching up to ~20 km)."""
    best = None
    for r in range(0, 25):
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                if max(abs(dx), abs(dy)) != r:
                    continue
                c = land.at(np.array([lon + dx / 120]), np.array([lat + dy / 120]))[0]
                if c:
                    return names[c - 1]
    return best


rows = []
lon, lat, ids, tm, drog = o["lon"], o["lat"], o["id"], o["time"], o["drogue_status"]
box = (lon > 29.5) & (lon < 32.6) & (lat > 31.0) & (lat < 31.9)
t_lo = dt.datetime(2000, 1, 1, tzinfo=dt.timezone.utc).timestamp()
t_hi = dt.datetime(2021, 5, 30, tzinfo=dt.timezone.utc).timestamp()
for did in np.unique(ids[box]):
    m = ids == did
    k = np.where(m & box & (tm >= t_lo) & (tm <= t_hi))[0]
    if len(k) == 0:
        continue
    i0 = k[0]
    if land.at(lon[i0:i0 + 1], lat[i0:i0 + 1])[0] != 0:
        continue
    t_end = tm[m].max()
    real_aground = bool(death.get(int(did)) == 1 and t_end - tm[i0] <= 30 * 86400)
    last = np.where(m)[0][-1]
    real_where = coast_country(float(lon[last]), float(lat[last])) if real_aground else None
    undrogued = not bool(drog[i0])
    wind, stokes = (acc["wind"], acc["stokes"]) if undrogued else (0.0, 0.0)
    n = 50
    t0 = np.full(n, (tm[i0] - EPOCH) / 86400.0)
    rec, st = V.run_multi(fields, land, np.full(n, lon[i0]), np.full(n, lat[i0]), t0, wind, stokes, 0.0, int(did) % 1000,
                          sigma=acc["flight_sigma_m_per_s"], T_days=acc["flight_T_days"], days=30)
    codes = land.at(rec[-1, 0], rec[-1, 1])
    beached = st == 1
    model_where = {}
    for c in np.unique(codes[beached]):
        model_where[names[c - 1]] = float(((codes == c) & beached).mean())
    rows.append(dict(id=int(did), start=dt.datetime.fromtimestamp(float(tm[i0]), dt.timezone.utc).strftime("%Y-%m-%d %H:%M"),
                     lon=round(float(lon[i0]), 3), lat=round(float(lat[i0]), 3), undrogued=undrogued,
                     record_days=round(float(min(t_end - tm[i0], 30 * 86400) / 86400), 1),
                     real_ran_aground_within_30d=real_aground, real_coast=real_where,
                     model_beached_within_30d=float(beached.mean()),
                     model_coasts=dict(sorted(model_where.items(), key=lambda kv: -kv[1]))))
    print(rows[-1], flush=True)
def group(rs):
    aground = [r for r in rs if r["real_ran_aground_within_30d"]]
    at_sea = [r for r in rs if not r["real_ran_aground_within_30d"] and r["record_days"] >= 30]
    unknown = [r for r in rs if not r["real_ran_aground_within_30d"] and r["record_days"] < 30]
    mean = lambda g: float(np.mean([r["model_beached_within_30d"] for r in g])) if g else None  # noqa: E731
    return dict(drifters=len(rs), ran_aground=len(aground), stayed_at_sea_30d=len(at_sea), record_ended_early=len(unknown),
                model_share_beached_where_real_ran_aground=mean(aground),
                model_share_beached_where_real_stayed_at_sea=mean(at_sea),
                model_top_coast_matches_real=sum(1 for r in aground if r["model_coasts"] and next(iter(r["model_coasts"])) == r["real_coast"]))


summary = dict(all=group(rows), undrogued=group([r for r in rows if r["undrogued"]]),
               drogued=group([r for r in rows if not r["undrogued"]]))
json.dump(dict(summary=summary, drifters=rows), open(OUT, "w"), indent=1)
print(summary)
