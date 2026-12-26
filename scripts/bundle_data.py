"""Copy the packed years the app ships with into public/data and write the manifest,
the land raster, the outlines and the real-buoy examples.

Usage: python -I scripts/bundle_data.py PACKED_DIR LAND_DIR DRIFTERS.npz FIRST_YEAR LAST_YEAR

The buoy examples are 10-day stretches from the *test* half of the drifters (the half
never used to choose any setting), inside the bundled years and east of 24E.
"""
import hashlib, json, os, shutil, sys
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reference_model as M  # noqa: E402
import validate as V  # noqa: E402  (segment rules and the fit/test split)

PACKED, LAND, DRIFT, Y0, Y1 = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "data")
os.makedirs(os.path.join(OUT, "fields"), exist_ok=True)

man = json.load(open(os.path.join(PACKED, "manifest.json")))
years = [y for y in man["years"] if Y0 <= y["year"] <= Y1]
for y in years:
    src = os.path.join(PACKED, y["file"])
    assert hashlib.sha256(open(src, "rb").read()).hexdigest() == y["sha256"]
    shutil.copyfile(src, os.path.join(OUT, "fields", y["file"]))
man["years"] = years
json.dump(man, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
for f in ("land.bin", "outlines.json"):
    shutil.copyfile(os.path.join(LAND, f), os.path.join(OUT, f))
shutil.copyfile(os.path.join(LAND, "countries.json"), os.path.join(ROOT, "src", "data", "countries.json"))

# Real-buoy examples.
land = M.Land(os.path.join(LAND, "land.bin"))
o = dict(np.load(DRIFT))
segs = V.segments(o, land)
t_lo = (pd.Timestamp(f"{Y0}-01-01") - pd.Timestamp("1970-01-01")).total_seconds()
t_hi = (pd.Timestamp(f"{Y1}-12-20") - pd.Timestamp("1970-01-01")).total_seconds()
pick = [s for s in segs if V.split(s["id"]) == "test" and t_lo <= s["t0"] <= t_hi and s["lon"][0] > 24.0]
# One stretch per buoy and month, undrogued first, then by date.
seen, chosen = set(), []
for s in sorted(pick, key=lambda s: (s["kind"] != "undrogued", s["t0"])):
    key = (s["id"], pd.Timestamp(s["t0"], unit="s").strftime("%Y-%m"))
    if key in seen:
        continue
    seen.add(key)
    chosen.append(s)
chosen = sorted(chosen[:40], key=lambda s: s["t0"])
ids = set(int(s["id"]) for s in chosen)
obs_sel = np.isin(o["id"], list(ids))
out = []
for s in chosen:
    m = (o["id"] == s["id"]) & (o["time"] >= s["t0"]) & (o["time"] <= s["t0"] + 10 * 86400)
    tt = o["time"][m]
    keep = ((tt - s["t0"]) % (6 * 3600)) == 0
    lon, lat = o["lon"][m][keep], o["lat"][m][keep]
    assert len(lon) == 41
    t0_day = (s["t0"] - (pd.Timestamp("1993-01-01") - pd.Timestamp("1970-01-01")).total_seconds()) / 86400
    out.append({"id": int(s["id"]), "kind": s["kind"], "t0": t0_day,
                "track": [round(float(v), 5) for pair in zip(lon, lat) for v in pair]})
json.dump(out, open(os.path.join(OUT, "buoys.json"), "w"), separators=(",", ":"))
print(len(years), "years,", len(out), "buoy stretches",
      sum(1 for b in out if b["kind"] == "undrogued"), "undrogued")
