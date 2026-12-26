"""Readers for the packed files, shared by the Python packer and the reference model."""
import gzip, struct
import numpy as np

LON0, LON1, LAT0, LAT1 = -6.0, 42.0, 30.0, 47.0
STEP = 0.25


def read_land(path):
    """Decode land.bin into a (ny, nx) uint8 array (0 = sea, k = country k-1), row 0 = south."""
    b = open(path, "rb").read()
    magic, nx, ny, res, lon0, lat0 = struct.unpack_from("<4sIIIdd", b, 0)
    assert magic == b"LND1"
    p = struct.calcsize("<4sIIIdd")
    starts = struct.unpack_from(f"<{ny}I", b, p); p += 4 * ny
    (nruns,) = struct.unpack_from("<I", b, p); p += 4
    runs = np.frombuffer(b, dtype=np.dtype([("v", "u1"), ("n", "<u2")]), count=nruns, offset=p)
    grid = np.zeros((ny, nx), np.uint8)
    for y in range(ny):
        a = starts[y]; e = starts[y + 1] if y + 1 < ny else nruns
        grid[y] = np.repeat(runs["v"][a:e], runs["n"][a:e])
    return grid, dict(nx=nx, ny=ny, res=res, lon0=lon0, lat0=lat0)


def needed_nodes(land, info, nx, ny):
    """Field grid nodes whose value can influence a bottle that is at sea.

    A node matters if any of the four field cells touching it holds a sea sub-cell of
    the land raster (bilinear interpolation reads the four corners of a cell)."""
    r = info["res"]; k = int(round(STEP * r))
    sea = land == 0
    # Field cell (i, j) spans lon0 + i*STEP .. +STEP, lat0 + j*STEP .. +STEP.
    cny, cnx = ny - 1, nx - 1
    cell_sea = np.zeros((cny, cnx), bool)
    for j in range(cny):
        for i in range(cnx):
            cell_sea[j, i] = sea[j * k:(j + 1) * k, i * k:(i + 1) * k].any()
    need = np.zeros((ny, nx), bool)
    need[:-1, :-1] |= cell_sea; need[1:, :-1] |= cell_sea; need[:-1, 1:] |= cell_sea; need[1:, 1:] |= cell_sea
    return need


def read_fields(path, raw=False):
    """Decode one packed year file into (header dict, values (nvars, ndays, ny, nx)).

    With raw=True the values are the stored int16 numbers and the header carries
    "scales"; otherwise they are float32 physical values."""
    b = open(path, "rb").read()
    if b[:2] == b"\x1f\x8b":
        b = gzip.decompress(b)
    magic, ver, nx, ny, nv, lon0, lat0, step, day0, nd = struct.unpack_from("<4sIIIIdddiI", b, 0)
    assert magic == b"NDF1" and ver == 1
    scales = np.frombuffer(b, "<f4", count=nv, offset=64)
    n = nd * ny * nx
    q = np.empty((nv, nd, ny, nx), np.int16)
    p = 64 + 4 * nv
    for v in range(nv):
        planes = np.frombuffer(b, np.uint8, count=2 * n, offset=p).reshape(2, n)
        p += 2 * n
        dq = (planes[0].astype(np.uint16) | (planes[1].astype(np.uint16) << 8)).view(np.int16).reshape(nd, ny, nx)
        q[v] = np.cumsum(dq, axis=0, dtype=np.int16)
    h = dict(nx=nx, ny=ny, nvars=nv, lon0=lon0, lat0=lat0, step=step, day0=day0, ndays=nd,
             scales=scales.astype(np.float64))
    if raw:
        return h, q
    return h, q.astype(np.float32) * scales[:, None, None, None]
