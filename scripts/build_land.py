"""Build the land/country raster and the map outlines from Natural Earth 10m.

Usage: python -I scripts/build_land.py NE_DIR OUT_DIR

* land raster: 1/120 degree cells over the model domain; each cell holds 0 for sea
  or 1 + the index of the country whose polygon contains the cell centre.
  Stored row by row as run lengths (see src/core/land.ts for the reader).
* outlines: the same country polygons, clipped to the domain and simplified to
  0.004 degrees, for drawing only.
"""
import json, sys, struct, zlib, hashlib
import numpy as np, shapefile
from shapely.geometry import shape, box, mapping
from shapely.ops import unary_union
from rasterio import features
from rasterio.transform import from_origin

NE, OUT = sys.argv[1], sys.argv[2]
LON0, LON1, LAT0, LAT1 = -6.0, 42.0, 30.0, 47.0
RES = 120  # cells per degree
NX, NY = int((LON1 - LON0) * RES), int((LAT1 - LAT0) * RES)
dom = box(LON0 - 0.5, LAT0 - 0.5, LON1 + 0.5, LAT1 + 0.5)

r = shapefile.Reader(f"{NE}/ne_10m_admin_0_countries/ne_10m_admin_0_countries.shp", encoding="utf-8")
names, geoms = [], []
for sr in r.iterShapeRecords():
    g = shape(sr.shape.__geo_interface__)
    if not g.is_valid:
        g = g.buffer(0)
    if not g.intersects(dom):
        continue
    names.append({"name": sr.record["NAME"], "iso": sr.record["ADM0_A3"]})
    geoms.append(g.intersection(dom))
order = sorted(range(len(names)), key=lambda i: names[i]["name"])
names = [names[i] for i in order]
geoms = [geoms[i] for i in order]
print(len(names), "countries in domain")

transform = from_origin(LON0, LAT1, 1 / RES, 1 / RES)  # row 0 = north edge
grid = features.rasterize(((g, i + 1) for i, g in enumerate(geoms)), out_shape=(NY, NX),
                          transform=transform, fill=0, dtype="uint8", all_touched=False)
grid = grid[::-1]  # row 0 = south edge (lat0), matching the field grids
land_frac = (grid > 0).mean()
print("land fraction", land_frac)

# Run-length encode each row: pairs (value, run) as uint8 value + uint16 run.
runs = bytearray()
row_starts = []
nruns = 0
for y in range(NY):
    row = grid[y]
    row_starts.append(nruns)
    x = 0
    while x < NX:
        v = row[x]
        e = x
        while e < NX and row[e] == v:
            e += 1
        runs += struct.pack("<BH", int(v), e - x)
        nruns += 1
        x = e
header = struct.pack("<4sIIIdd", b"LND1", NX, NY, RES, LON0, LAT0)
blob = header + struct.pack(f"<{NY}I", *row_starts) + struct.pack("<I", nruns) + bytes(runs)
open(f"{OUT}/land.bin", "wb").write(blob)
print("land.bin", len(blob), "bytes,", nruns, "runs")

# Outlines for drawing: simplified, clipped to the visible domain, coordinates in 1/1000 degree.
view = box(LON0, LAT0, LON1, LAT1)
out = []
for n, g in zip(names, geoms):
    gg = g.intersection(view).simplify(0.004, preserve_topology=True)
    if gg.is_empty:
        continue
    polys = [gg] if gg.geom_type == "Polygon" else [p for p in getattr(gg, "geoms", []) if p.geom_type == "Polygon"]
    rings = []
    for p in polys:
        if p.area < 1e-5:
            continue
        for ring in [p.exterior, *p.interiors]:
            c = np.round(np.asarray(ring.coords) * 1000).astype(int)
            d = np.diff(c, axis=0, prepend=[[0, 0]])
            rings.append(d.reshape(-1).tolist())
    out.append({"name": n["name"], "iso": n["iso"], "rings": rings})
json.dump({"scale": 1000, "countries": out}, open(f"{OUT}/outlines.json", "w"), separators=(",", ":"))
json.dump(names, open(f"{OUT}/countries.json", "w"), indent=1, ensure_ascii=False)
for f in ["land.bin", "outlines.json", "countries.json"]:
    print(f, hashlib.sha256(open(f"{OUT}/{f}", "rb").read()).hexdigest()[:16])
