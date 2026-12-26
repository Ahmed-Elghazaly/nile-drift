"""Check every packed year against the extracted float32 fields.

Usage: python -I scripts/check_pack.py EXTRACT_DIR LAND_BIN PACKED_DIR

For each year and variable: on every grid node a bottle at sea can feel, the decoded
value must be within half a quantisation step of the (land-filled) original, and every
other node must be 0.
"""
import json, os, sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ndlib  # noqa: E402
import pack_fields as P  # noqa: E402

src, land_path, packed = sys.argv[1:4]
land, info = ndlib.read_land(land_path)
spans = P.load_all(src)
man = json.load(open(os.path.join(packed, "manifest.json")))
worst = {}
for y in man["years"]:
    h, f = ndlib.read_fields(os.path.join(packed, y["file"]))
    need = ndlib.needed_nodes(land, info, h["nx"], h["ny"])
    d0, d1 = h["day0"], h["day0"] + h["ndays"]
    for k, v in enumerate(P.VARS):
        parts = []
        for s, e, fn in spans:
            if e <= d0 or s >= d1:
                continue
            z = np.load(fn)
            parts.append(z[v][max(s, d0) - s:min(e, d1) - s])
        a = np.concatenate(parts)
        if np.isnan(a).any():
            a = P.fill_land(a)
        err = float(np.abs(f[k][:, need] - a[:, need]).max())
        half = P.SCALE[v] / 2
        assert err <= half * 1.001, (y["year"], v, err, half)
        assert (f[k][:, ~need] == 0).all(), (y["year"], v)
        worst[v] = max(worst.get(v, 0.0), err)
    print(y["year"], "ok", flush=True)
print("largest error per variable:", {k: f"{v:.6g}" for k, v in worst.items()})
