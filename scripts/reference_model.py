"""Reference drift model in NumPy, written separately from the TypeScript engine.

It follows the same written specification (docs/MODEL.md) and is used for two
things: the accuracy checks against real drifters (scripts/validate.py) and the
fixtures that the TypeScript tests must reproduce (tests/fixtures/reference.json).
"""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import ndlib

R_EARTH = 6371000.0
DEG = 180.0 / np.pi


class Fields:
    """Daily fields for a run of consecutive years, decoded from data/fields/*.ndf."""

    def __init__(self, folder, years):
        hs, arrs = [], []
        for y in years:
            h, a = ndlib.read_fields(os.path.join(folder, f"{y}.ndf"), raw=True)
            if hs:
                assert h["day0"] == hs[-1]["day0"] + hs[-1]["ndays"], "years must be consecutive"
            hs.append(h); arrs.append(a)
        h = hs[0]
        self.nx, self.ny = h["nx"], h["ny"]
        self.lon0, self.lat0, self.step = h["lon0"], h["lat0"], h["step"]
        self.day0 = h["day0"]
        self.scales = h["scales"][:, None]  # float64; values are int16 * scale, as in fields.ts
        self.data = np.concatenate(arrs, axis=1)  # int16 (nvars, ndays, ny, nx)
        self.ndays = self.data.shape[1]

    def sample(self, lon, lat, t):
        """Bilinear in space, linear in time between daily means centred at noon UTC.
        Returns (nvars, n) array."""
        x = (lon - self.lon0) / self.step
        y = (lat - self.lat0) / self.step
        i = np.clip(np.floor(x), 0, self.nx - 2).astype(np.int64)
        j = np.clip(np.floor(y), 0, self.ny - 2).astype(np.int64)
        fx = np.clip(x - i, 0.0, 1.0); fy = np.clip(y - j, 0.0, 1.0)
        s = np.clip(t - 0.5 - self.day0, 0.0, self.ndays - 1.0)
        k = np.minimum(np.floor(s), self.ndays - 2).astype(np.int64)
        ft = s - k
        d = self.data
        sc = self.scales
        def at(kk):
            v00 = d[:, kk, j, i] * sc; v10 = d[:, kk, j, i + 1] * sc
            v01 = d[:, kk, j + 1, i] * sc; v11 = d[:, kk, j + 1, i + 1] * sc
            return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy
        return at(k) * (1 - ft) + at(k + 1) * ft


class Land:
    def __init__(self, path):
        self.grid, info = ndlib.read_land(path)
        self.res, self.lon0, self.lat0 = info["res"], info["lon0"], info["lat0"]
        self.ny, self.nx = self.grid.shape

    def at(self, lon, lat):
        """Country code (0 = sea) of the raster cell holding each point; off the raster counts as sea."""
        c = np.floor((lon - self.lon0) * self.res).astype(np.int64)
        r = np.floor((lat - self.lat0) * self.res).astype(np.int64)
        ok = (c >= 0) & (c < self.nx) & (r >= 0) & (r < self.ny)
        out = np.zeros(np.shape(lon), np.uint8)
        out[ok] = self.grid[r[ok], c[ok]]
        return out


def velocity(fields, lon, lat, t, wind, stokes):
    f = fields.sample(lon, lat, t)
    u = f[0] + stokes * f[2] + wind * f[4]
    v = f[1] + stokes * f[3] + wind * f[5]
    return u, v


def rates(fields, lon, lat, t, wind, stokes):
    u, v = velocity(fields, lon, lat, t, wind, stokes)
    return u / (R_EARTH * np.cos(lat / DEG)) * DEG, v / R_EARTH * DEG  # degrees per second


LON0, LON1, LAT0, LAT1 = -6.0, 42.0, 30.0, 47.0


def run(fields, land, lon, lat, t0, days, wind=0.0, stokes=1.0, dt=3600.0, record_every=24, beach=True):
    """Integrate with classic RK4 (no random walk). Returns positions recorded every
    `record_every` steps (including the start) and the final state code
    (0 at sea, 1 beached, 2 left the map)."""
    lon = np.array(lon, np.float64); lat = np.array(lat, np.float64)
    state = np.zeros(lon.shape, np.int8)
    steps = int(round(days * 86400 / dt))
    out = [np.stack([lon.copy(), lat.copy()])]
    for n in range(steps):
        t = t0 + n * dt / 86400.0
        act = state == 0
        if not act.any():
            break
        x, y = lon[act], lat[act]
        h = dt / 86400.0
        k1 = rates(fields, x, y, t, wind, stokes)
        k2 = rates(fields, x + 0.5 * dt * k1[0], y + 0.5 * dt * k1[1], t + 0.5 * h, wind, stokes)
        k3 = rates(fields, x + 0.5 * dt * k2[0], y + 0.5 * dt * k2[1], t + 0.5 * h, wind, stokes)
        k4 = rates(fields, x + dt * k3[0], y + dt * k3[1], t + h, wind, stokes)
        nx_ = x + dt / 6.0 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])
        ny_ = y + dt / 6.0 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])
        left = (nx_ < LON0) | (nx_ > LON1) | (ny_ < LAT0) | (ny_ > LAT1)
        hit = (land.at(nx_, ny_) != 0) & ~left if beach else np.zeros_like(left)
        idx = np.where(act)[0]
        # Beached: stop at the first land point on the straight step, found by bisection.
        if hit.any():
            a_x, a_y, b_x, b_y = x[hit], y[hit], nx_[hit], ny_[hit]
            lo = np.zeros(a_x.shape); hi = np.ones(a_x.shape)
            for _ in range(12):
                mid = 0.5 * (lo + hi)
                land_mid = land.at(a_x + (b_x - a_x) * mid, a_y + (b_y - a_y) * mid) != 0
                hi = np.where(land_mid, mid, hi); lo = np.where(land_mid, lo, mid)
            nx_[hit] = a_x + (b_x - a_x) * hi; ny_[hit] = a_y + (b_y - a_y) * hi
        lon[idx] = nx_; lat[idx] = ny_
        state[idx[hit]] = 1
        state[idx[left]] = 2
        if (n + 1) % record_every == 0:
            out.append(np.stack([lon.copy(), lat.copy()]))
    while len(out) < steps // record_every + 1:
        out.append(np.stack([lon.copy(), lat.copy()]))
    return np.stack(out), state


def haversine(lon1, lat1, lon2, lat2):
    p1, p2 = lat1 / DEG, lat2 / DEG
    a = np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin((lon2 - lon1) / DEG / 2) ** 2
    return 2 * R_EARTH * np.arcsin(np.sqrt(np.minimum(1.0, a)))
