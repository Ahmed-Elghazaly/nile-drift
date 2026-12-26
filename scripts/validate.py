"""Check the drift model against real drifting buoys of the NOAA Global Drifter Program.

Usage: python -I scripts/validate.py DRIFTERS.npz FIELDS_DIR LAND_BIN OUT_JSON

DRIFTERS.npz holds the hourly GDP v2.01.1 observations of every drifter that started
or ended in the model domain (written by scripts/get_drifters.py).

Method (docs/ACCURACY.md explains it in words):
  * 10-day segments start at 00:00 UTC every 2 days wherever a drifter has an unbroken
    hourly record for the next 10 days inside the domain, and its drogue state does not
    change during the segment. Undrogued drifters (lost their 15 m sea anchor) are the
    closest real analogue of a floating bottle.
  * Drifters are split in two by a hash of their ID. The wind factor and the random-walk
    strength are chosen on the "fit" half; every number reported for the "test" half
    comes from drifters never used for choosing anything.
  * Separation = great-circle distance between the real and the simulated position.
    Skill = Liu & Weisberg (2011) skill score with n = 1.
"""
import hashlib, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import reference_model as M

SEG_DAYS = 10
LEADS = [1, 2, 3, 5, 7, 10]
EPOCH = pd.Timestamp("1993-01-01")
YEARS = list(range(2000, 2022))


def segments(o, land):
    ids, t, lon, lat, drog = o["id"], o["time"], o["lon"], o["lat"], o["drogue_status"]
    out = []
    order = np.lexsort((t, ids))
    ids, t, lon, lat, drog = ids[order], t[order], lon[order], lat[order], drog[order]
    t_end_fields = (pd.Timestamp("2021-06-30") - pd.Timestamp("1970-01-01")).total_seconds()
    for did in np.unique(ids):
        s = np.where(ids == did)[0]
        tt = t[s]
        starts = tt[(tt % 86400 == 0)]
        last = -1e18
        for st in starts:
            if st - last < 2 * 86400 - 1:
                continue
            if st < (pd.Timestamp("2000-01-01") - pd.Timestamp("1970-01-01")).total_seconds():
                continue
            if st + SEG_DAYS * 86400 > t_end_fields:
                continue
            i0 = np.searchsorted(tt, st)
            i1 = i0 + SEG_DAYS * 24
            if i1 >= len(tt) or tt[i1] != st + SEG_DAYS * 86400:
                continue  # a gap somewhere in the window
            w = s[i0:i1 + 1]
            x, y = lon[w], lat[w]
            if not ((x > M.LON0) & (x < M.LON1) & (y > M.LAT0) & (y < M.LAT1)).all():
                continue
            d = drog[w]
            if d.all():
                kind = "drogued"
            elif not d.any():
                kind = "undrogued"
            else:
                continue
            if land.at(x[:1], y[:1])[0] != 0:
                continue
            path = np.concatenate([[0.0], np.cumsum(M.haversine(x[:-1], y[:-1], x[1:], y[1:]))])
            out.append(dict(id=int(did), t0=st, kind=kind, lon=x[::24].copy(), lat=y[::24].copy(), path=path[::24].copy()))
            last = st
    return out


def split(did):
    return "fit" if int(hashlib.sha256(str(did).encode()).hexdigest(), 16) % 2 == 0 else "test"


def simulate(fields, land, segs, wind, stokes, members=1, K=0.0, seed=0, sigma=0.0, T_days=1.0):
    lon0 = np.repeat([s["lon"][0] for s in segs], members)
    lat0 = np.repeat([s["lat"][0] for s in segs], members)
    t0 = np.repeat([(pd.Timestamp(s["t0"], unit="s") - EPOCH).total_seconds() / 86400 for s in segs], members)
    # Segments start at different times: integrate in absolute time with per-particle t.
    return run_multi(fields, land, lon0, lat0, t0, wind, stokes, K, seed, sigma=sigma, T_days=T_days)


def run_multi(fields, land, lon, lat, t0, wind, stokes, K, seed, dt=3600.0, sigma=0.0, T_days=1.0, days=SEG_DAYS):
    """K > 0: plain random walk. sigma > 0: random flight, i.e. each bottle carries an
    extra velocity that changes slowly (an Ornstein-Uhlenbeck process with standard
    deviation sigma per direction and memory T_days), as in docs/MODEL.md."""
    rng = np.random.default_rng(seed)
    lon = lon.astype(np.float64).copy(); lat = lat.astype(np.float64).copy()
    a_ou = np.exp(-dt / (T_days * 86400.0)); b_ou = sigma * np.sqrt(1 - a_ou ** 2)
    pu = rng.standard_normal(lon.shape) * sigma; pv = rng.standard_normal(lon.shape) * sigma
    state = np.zeros(lon.shape, np.int8)
    rec = [np.stack([lon.copy(), lat.copy()])]
    end_t = np.full(lon.shape, np.nan)
    for n in range(days * 24):
        t = t0 + n * dt / 86400.0
        a = state == 0
        x, y, tt = lon[a], lat[a], t[a]
        h = dt / 86400.0
        k1 = M.rates(fields, x, y, tt, wind, stokes)
        k2 = M.rates(fields, x + 0.5 * dt * k1[0], y + 0.5 * dt * k1[1], tt + 0.5 * h, wind, stokes)
        k3 = M.rates(fields, x + 0.5 * dt * k2[0], y + 0.5 * dt * k2[1], tt + 0.5 * h, wind, stokes)
        k4 = M.rates(fields, x + dt * k3[0], y + dt * k3[1], tt + h, wind, stokes)
        nx_ = x + dt / 6.0 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])
        ny_ = y + dt / 6.0 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])
        if sigma > 0:
            # extra velocity held for the step, then updated (exact OU update)
            nx_ += pu[a] * dt / (M.R_EARTH * np.cos(y / M.DEG)) * M.DEG
            ny_ += pv[a] * dt / M.R_EARTH * M.DEG
            pu[a] = pu[a] * a_ou + b_ou * rng.standard_normal(x.shape)
            pv[a] = pv[a] * a_ou + b_ou * rng.standard_normal(x.shape)
        if K > 0:
            sd = np.sqrt(2 * K * dt)
            nx_ += rng.standard_normal(x.shape) * sd / (M.R_EARTH * np.cos(ny_ / M.DEG)) * M.DEG
            ny_ += rng.standard_normal(x.shape) * sd / M.R_EARTH * M.DEG
        left = (nx_ < M.LON0) | (nx_ > M.LON1) | (ny_ < M.LAT0) | (ny_ > M.LAT1)
        hit = (land.at(nx_, ny_) != 0) & ~left
        idx = np.where(a)[0]
        # keep beached particles where they reached land (first land point on the step)
        if hit.any():
            ax, ay, bx, by = x[hit], y[hit], nx_[hit], ny_[hit]
            lo = np.zeros(ax.shape); hi = np.ones(ax.shape)
            for _ in range(12):
                mid = 0.5 * (lo + hi)
                lm = land.at(ax + (bx - ax) * mid, ay + (by - ay) * mid) != 0
                hi = np.where(lm, mid, hi); lo = np.where(lm, lo, mid)
            nx_[hit] = ax + (bx - ax) * hi; ny_[hit] = ay + (by - ay) * hi
        lon[idx] = nx_; lat[idx] = ny_
        state[idx[hit]] = 1; state[idx[left]] = 2
        end_t[idx[hit | left]] = (n + 1) * dt / 86400.0
        if (n + 1) % 24 == 0:
            rec.append(np.stack([lon.copy(), lat.copy()]))
    run_multi.end_days = end_t  # days after release when each particle stopped (NaN: still at sea)
    return np.stack(rec), state  # (days+1, 2, n)


def metrics(segs, rec):
    obs_lon = np.stack([s["lon"] for s in segs], 1)  # (days+1, nseg)
    obs_lat = np.stack([s["lat"] for s in segs], 1)
    path = np.stack([s["path"] for s in segs], 1)
    sep = M.haversine(rec[:, 0], rec[:, 1], obs_lon, obs_lat) / 1000.0  # km
    res = {}
    for L in LEADS:
        d = sep[L]
        # Liu & Weisberg (2011): c = sum_i d_i / sum_i l_oi over the daily marks up to L.
        c = sep[1:L + 1].sum(0) / np.maximum(path[1:L + 1].sum(0) / 1000.0, 1e-9)
        skill = np.maximum(0.0, 1.0 - c)
        res[str(L)] = dict(mean_km=float(d.mean()), median_km=float(np.median(d)), p90_km=float(np.percentile(d, 90)),
                           skill=float(skill.mean()))
    return res, sep


def stationary(segs):
    rec = np.stack([np.stack([np.full(SEG_DAYS + 1, s["lon"][0]), np.full(SEG_DAYS + 1, s["lat"][0])]) for s in segs], 2)
    return rec.transpose(1, 0, 2)  # (days+1, 2, nseg) like simulate()


def main():
    DRIFT, FIELDS, LAND, OUT = sys.argv[1:5]
    t_start = time.time()
    land = M.Land(LAND)
    o = dict(np.load(DRIFT))
    segs = segments(o, land)
    for s in segs:
        s["split"] = split(s["id"])
    print("segments", len(segs), flush=True)
    fields = M.Fields(FIELDS, YEARS)
    print("fields loaded", fields.data.shape, time.time() - t_start, flush=True)
    groups = {}
    for kind in ("undrogued", "drogued"):
        for sp in ("fit", "test"):
            groups[(kind, sp)] = [s for s in segs if s["kind"] == kind and s["split"] == sp]
    report = {"segments": {f"{k}/{s}": dict(n=len(v), drifters=len({x["id"] for x in v})) for (k, s), v in groups.items()},
              "leads_days": LEADS}
    print(report["segments"], flush=True)

    # 1. Wind factor for undrogued drifters, chosen on the fit half (3-day separation).
    alphas = [0.0, 0.0025, 0.005, 0.0075, 0.01, 0.0125, 0.015, 0.02, 0.03, 0.04]
    fit = groups[("undrogued", "fit")]
    scan = {}
    for st in (0.0, 0.5, 1.0, 1.5):
        for a in alphas:
            rec, _ = simulate(fields, land, fit, a, st)
            m, _ = metrics(fit, rec)
            scan[f"stokes={st:g},wind={a:g}"] = m
            print("fit scan", st, a, round(m["3"]["mean_km"], 2), round(m["3"]["skill"], 3), flush=True)
    report["undrogued_fit_scan"] = scan
    best = min(scan, key=lambda k: scan[k]["3"]["mean_km"])
    st_best = float(best.split(",")[0].split("=")[1]); a_best = float(best.split(",")[1].split("=")[1])
    report["chosen"] = dict(stokes=st_best, wind=a_best, by="lowest mean 3-day separation on the fit half")
    print("chosen", report["chosen"], flush=True)

    # 2. Test half, never used above.
    configs = {"current only": (0.0, 0.0), "current + Stokes": (0.0, 1.0),
               "chosen": (a_best, st_best), "current + wind (no Stokes, same factor)": (a_best, 0.0)}
    tests = {}
    for kind in ("undrogued", "drogued"):
        g = groups[(kind, "test")]
        tests[kind] = {}
        m, _ = metrics(g, stationary(g)); tests[kind]["stays put (baseline)"] = m
        for name, (a, st) in configs.items():
            rec, state = simulate(fields, land, g, a, st)
            m, sep = metrics(g, rec)
            m["beached_share"] = float((state == 1).mean())
            tests[kind][name] = m
            print(kind, name, {L: round(m[str(L)]["mean_km"], 1) for L in LEADS}, flush=True)
        # Eastern basin subset with the chosen model.
        east = [s for s in g if s["lon"][0] > 25.0]
        if east:
            rec, _ = simulate(fields, land, east, a_best, st_best)
            m, _ = metrics(east, rec)
            m["n"] = len(east); m["drifters"] = len({s["id"] for s in east})
            tests[kind]["chosen, eastern basin (start east of 25E)"] = m
    report["test"] = tests

    # 3. Spread of the bottle cloud, chosen on the fit half so that the real drifter falls
    #    inside the circle holding half (nine tenths) of the simulated bottles half (nine
    #    tenths) of the time, at every lead from 1 to 10 days.
    members = 32
    def coverage(g, K, seed, sigma=0.0, T_days=1.0):
        rec, _ = simulate(fields, land, g, a_best, st_best, members=members, K=K, seed=seed, sigma=sigma, T_days=T_days)
        n = len(g)
        lonr = rec[:, 0].reshape(SEG_DAYS + 1, n, members); latr = rec[:, 1].reshape(SEG_DAYS + 1, n, members)
        cov = {}
        for L in LEADS:
            cx = lonr[L].mean(1); cy = latr[L].mean(1)
            dm = M.haversine(lonr[L], latr[L], cx[:, None], cy[:, None])
            do = M.haversine(np.array([s["lon"][L] for s in g]), np.array([s["lat"][L] for s in g]), cx, cy)
            r50 = np.percentile(dm, 50, axis=1); r90 = np.percentile(dm, 90, axis=1)
            cov[str(L)] = dict(inside50=float((do <= r50).mean()), inside90=float((do <= r90).mean()),
                               median_r50_km=float(np.median(r50) / 1000), median_r90_km=float(np.median(r90) / 1000))
        return cov
    # A plain random walk (diffusivity K) spreads as the square root of time, while the
    # real misses grow almost in proportion to time, so no single K fits every lead
    # (docs/accuracy-random-walk.json has that scan). A random flight does fit.
    def badness(cov):
        return float(np.mean([abs(cov[str(L)]["inside50"] - 0.5) + abs(cov[str(L)]["inside90"] - 0.9) for L in LEADS]))
    scan = {}
    # A fixed random half of the fit segments keeps the scan quick.
    sub = [fit[i] for i in sorted(np.random.default_rng(5).choice(len(fit), size=min(800, len(fit)), replace=False))]
    for sigma in (0.10, 0.13, 0.16):
        for T in (1.0, 2.0, 4.0):
            c = coverage(sub, 0.0, 1, sigma=sigma, T_days=T)
            scan[f"sigma={sigma:g},T={T:g}"] = dict(coverage=c, badness=badness(c))
            print("flight", sigma, T, round(badness(c), 3), {L: (round(c[str(L)]["inside50"], 2), round(c[str(L)]["inside90"], 2)) for L in (1, 3, 10)}, flush=True)
    report["undrogued_fit_flight_scan"] = scan
    best_f = min(scan, key=lambda k: scan[k]["badness"])
    sigma_best = float(best_f.split(",")[0].split("=")[1]); T_best = float(best_f.split(",")[1].split("=")[1])
    report["chosen"]["flight_sigma_m_per_s"] = sigma_best
    report["chosen"]["flight_T_days"] = T_best
    report["test_coverage"] = {"undrogued": coverage(groups[("undrogued", "test")], 0.0, 2, sigma=sigma_best, T_days=T_best)}
    report["runtime_s"] = time.time() - t_start
    json.dump(report, open(OUT, "w"), indent=1)
    print("done", time.time() - t_start)


if __name__ == "__main__":
    main()
