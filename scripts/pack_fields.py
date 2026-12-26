"""Pack the extracted ARCO-OCEAN surface fields into one file per calendar year.

Usage: python -I scripts/pack_fields.py EXTRACT_DIR LAND_BIN OUT_DIR [first_year last_year]

Input: the .npz batches written by scripts/extract_arco.py (float32, NaN on land).
Each output file data/fields/YYYY.ndf is gzip of the bytes below. (The name has no
.gz on purpose: some web servers would otherwise announce the file as
gzip-encoded and the browser would unpack it before the app sees it.)


  header (64 bytes, little-endian)
    magic "NDF1", uint32 version=1, uint32 nx, uint32 ny, uint32 nvars,
    float64 lon0, float64 lat0, float64 step (degrees),
    int32 day0 (days since 1993-01-01 of the first day), uint32 ndays, 12 bytes reserved
  nvars x float32 scale (physical value = int16 * scale)
  then for each var a block of 2 * ndays * ny * nx bytes: the int16 values q[day][row][col]
  (row 0 = southernmost latitude) stored as day-to-day differences (q[0] as is, then
  q[d] - q[d-1], wrapping int16), split into two byte planes (all low bytes, then all
  high bytes). Both tricks only help gzip; decoding undoes them exactly.

Grid nodes that no bottle at sea can feel (see ndlib.needed_nodes) are stored as 0.

Variables, in order: uo, vo (GLORYS12 surface current, 0.494 m), usd, vsd (WAVERYS
surface Stokes drift), u10, v10 (ERA5 10 m wind). Ocean variables are NaN on the
model's land cells; those cells are filled by repeated averaging of wet neighbours
(see fill_land) so that a bottle close to the true coastline still sees the nearby
sea's current. Winds are defined everywhere.
"""
import glob, gzip, json, os, struct, sys, hashlib, datetime as dt
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ndlib  # noqa: E402

VARS = ["uo", "vo", "usd", "vsd", "10u", "10v"]
NAMES = ["uo", "vo", "usd", "vsd", "u10", "v10"]
# Quantisation steps: 0.2 mm/s for currents and Stokes drift, 1 cm/s for wind. The largest
# rounding error (half a step) moves a bottle at most 8.6 m a day from currents and, with a
# 4 % wind factor, 17 m a day from wind; tests/precision check the effect on whole tracks.
SCALE = {"uo": 2e-4, "vo": 2e-4, "usd": 2e-4, "vsd": 2e-4, "10u": 1e-2, "10v": 1e-2}
LON0, LAT0, STEP = -6.0, 30.0, 0.25
EPOCH = dt.date(1993, 1, 1)


def fill_land(a):
    """Fill NaN cells of a (days, ny, nx) array from their wet 8-neighbours, repeatedly."""
    a = a.copy()
    for _ in range(1000):
        nan = np.isnan(a)
        if not nan.any():
            break
        p = np.pad(a, ((0, 0), (1, 1), (1, 1)), constant_values=np.nan)
        s = np.zeros_like(a)
        n = np.zeros_like(a)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                q = p[:, 1 + dy : 1 + dy + a.shape[1], 1 + dx : 1 + dx + a.shape[2]]
                ok = ~np.isnan(q)
                s += np.where(ok, q, 0)
                n += ok
        upd = nan & (n > 0)
        a[upd] = s[upd] / n[upd]
    a[np.isnan(a)] = 0.0
    return a


def load_all(src):
    files = sorted(glob.glob(f"{src}/days_*.npz"))
    spans = []
    for f in files:
        b = os.path.basename(f)[5:-4].split("_")
        spans.append((int(b[0]), int(b[1]), f))
    spans.sort()
    return spans


def main():
    src, land_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
    y0 = int(sys.argv[4]) if len(sys.argv) > 4 else 1993
    y1 = int(sys.argv[5]) if len(sys.argv) > 5 else 2021
    os.makedirs(out, exist_ok=True)
    land, info = ndlib.read_land(land_path)
    spans = load_all(src)
    total = spans[-1][1]
    manifest = {"source": "ARCO-OCEAN s3://ogs-arco-ocean/dataset/tres=1d/res=0p25/levels=10", "vars": NAMES,
                "scale": [SCALE[v] for v in VARS], "lon0": LON0, "lat0": LAT0, "step": STEP, "years": []}
    for year in range(y0, y1 + 1):
        d0 = (dt.date(year, 1, 1) - EPOCH).days
        d1 = min((dt.date(year + 1, 1, 1) - EPOCH).days, total)
        if d0 >= d1:
            continue
        parts = {v: [] for v in VARS}
        for s, e, f in spans:
            if e <= d0 or s >= d1:
                continue
            z = np.load(f)
            a, b = max(s, d0) - s, min(e, d1) - s
            for v in VARS:
                parts[v].append(z[v][a:b])
        arrs = {v: np.concatenate(parts[v]) for v in VARS}
        nd, ny, nx = arrs["uo"].shape
        need = ndlib.needed_nodes(land, info, nx, ny)
        assert nd == d1 - d0, (year, nd, d1 - d0)
        body = bytearray()
        for v in VARS:
            a = arrs[v]
            if np.isnan(a).any():
                a = fill_land(a)
            q = np.round(a / SCALE[v])
            q[:, ~need] = 0
            assert np.abs(q).max() < 32767, (v, np.abs(a).max())
            q = q.astype(np.int16)
            dq = np.diff(q, axis=0, prepend=np.zeros((1, ny, nx), np.int16))  # wraps like the decoder
            b = dq.astype("<i2").tobytes()
            body += np.frombuffer(b, np.uint8).reshape(-1, 2).T.tobytes()
        hdr = struct.pack("<4sIIIIdddiI12x", b"NDF1", 1, nx, ny, len(VARS), LON0, LAT0, STEP, d0, nd)
        assert len(hdr) == 64
        blob = hdr + struct.pack(f"<{len(VARS)}f", *[SCALE[v] for v in VARS]) + bytes(body)
        gz = gzip.compress(blob, compresslevel=9, mtime=0)
        name = f"{year}.ndf"
        open(f"{out}/{name}", "wb").write(gz)
        manifest["years"].append({"year": year, "file": name, "day0": d0, "ndays": nd, "bytes": len(gz),
                                  "sha256": hashlib.sha256(gz).hexdigest(),
                                  "content_sha256": hashlib.sha256(blob).hexdigest()})
        print(year, nd, len(gz) / 1e6, "MB", flush=True)
    manifest["nx"], manifest["ny"] = nx, ny
    json.dump(manifest, open(f"{out}/manifest.json", "w"), indent=1)


if __name__ == "__main__":
    main()
