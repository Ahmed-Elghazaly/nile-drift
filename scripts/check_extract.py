"""Check the block-range reader in extract_arco.py against decoding whole chunks.

Usage: python -I scripts/check_extract.py [DAY]

Downloads one day's full chunks (about 45 MB) for every variable, decodes them with
numcodecs' Blosc, and compares the Mediterranean rows with what read_rows() returns.
"""
import os, sys

import numpy as np
from numcodecs import Blosc

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extract_arco as A  # noqa: E402

day = int(sys.argv[1]) if len(sys.argv) > 1 else 9000
ok = True
for v, nd in A.VARS.items():
    key = f"{A.BASE}/{v}/{day}.0.0.0" if nd == 4 else f"{A.BASE}/{v}/{day}.0.0"
    full = np.frombuffer(Blosc().decode(A.fs.cat(key)), "<f4").reshape((10, 721, 1440) if nd == 4 else (721, 1440))
    ref = (full[0] if nd == 4 else full)[A.R0:A.R1 + 1]
    mine = A.read_rows(key, 0)
    same = np.array_equal(mine, ref, equal_nan=True)
    ok &= same
    print(v, "identical" if same else "DIFFERENT")
sys.exit(0 if ok else 1)
