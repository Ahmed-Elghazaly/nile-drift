"""Extract the Mediterranean surface rows of ARCO-OCEAN daily fields using HTTP
range requests on individual blosc blocks (no full-chunk downloads)."""
import s3fs, struct, numpy as np, lz4.block, sys, os
from concurrent.futures import ThreadPoolExecutor
fs = s3fs.S3FileSystem(anon=True, client_kwargs={"region_name":"eu-south-1"})
BASE = "ogs-arco-ocean/dataset/tres=1d/res=0p25/levels=10"
NLAT, NLON = 721, 1440
LAT0, LAT1 = 30.0, 47.0          # inclusive
R0, R1 = int((LAT0+90)/0.25), int((LAT1+90)/0.25)   # 480..548
COLS = np.r_[np.arange(1416, 1440), np.arange(0, 169)]  # -6..42 E
VARS = {"uo": 4, "vo": 4, "usd": 3, "vsd": 3, "10u": 3, "10v": 3}  # ndim

def unshuffle(buf, typesize):
    a = np.frombuffer(buf, np.uint8)
    n = len(a) // typesize
    out = a[: n*typesize].reshape(typesize, n).T.reshape(-1)
    return np.concatenate([out, a[n*typesize:]]).tobytes()

def decode_block(raw, bsize, typesize, flags):
    shuffle = flags & 0x01
    dont_split = flags & 0x10
    if flags & 0x02:  # memcpyed
        return raw[:bsize]
    nstreams = 1 if dont_split else typesize
    if shuffle == 0: nstreams = 1 if dont_split else nstreams
    neb = bsize // nstreams
    out = bytearray(); p = 0
    for _ in range(nstreams):
        csize = struct.unpack_from("<i", raw, p)[0]; p += 4
        piece = raw[p:p+csize]; p += csize
        if csize == neb: out += piece
        else: out += lz4.block.decompress(piece, uncompressed_size=neb)
    out = bytes(out)
    if shuffle: out = unshuffle(out, typesize)
    return out

def read_rows(key, level_offset):
    """Return float32 array (R1-R0+1, NLON) for the level starting at level_offset elements."""
    h = fs.cat_file(key, start=0, end=16)
    ver, verlz, flags, ts, nbytes, bsize, cbytes = struct.unpack("<BBBBIII", h)
    nb = -(-nbytes // bsize)
    bst = np.frombuffer(fs.cat_file(key, start=16, end=16+4*nb), "<i4")
    e0 = (level_offset + R0*NLON) * 4; e1 = (level_offset + (R1+1)*NLON) * 4
    b0, b1 = e0 // bsize, (e1-1) // bsize
    end = int(bst[b1+1]) if b1+1 < nb else cbytes
    raw = fs.cat_file(key, start=int(bst[b0]), end=end)
    out = bytearray()
    for b in range(b0, b1+1):
        s = int(bst[b]) - int(bst[b0]); e = (int(bst[b+1]) if b+1 < nb else cbytes) - int(bst[b0])
        this = min(bsize, nbytes - b*bsize)
        out += decode_block(raw[s:e], this, ts, flags)
    arr = np.frombuffer(bytes(out), "<f4")
    start = e0//4 - b0*bsize//4
    return arr[start:start + (R1-R0+1)*NLON].reshape(R1-R0+1, NLON)

def day(t):
    res = {}
    for v, nd in VARS.items():
        key = f"{BASE}/{v}/{t}.0.0.0" if nd == 4 else f"{BASE}/{v}/{t}.0.0"
        rows = read_rows(key, 0)
        res[v] = rows[:, COLS]
    return t, res

if __name__ == "__main__":
    t0, t1 = int(sys.argv[1]), int(sys.argv[2])
    out = f"/tmp/work/fields/days_{t0:05d}_{t1:05d}.npz"
    if os.path.exists(out): sys.exit(0)
    arrs = {v: np.zeros((t1-t0, R1-R0+1, len(COLS)), np.float32) for v in VARS}
    with ThreadPoolExecutor(16) as ex:
        for t, res in ex.map(day, range(t0, t1)):
            for v in VARS: arrs[v][t-t0] = res[v]
    np.savez(out, **arrs)
    print("saved", out, flush=True)
