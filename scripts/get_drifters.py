"""Download the hourly NOAA Global Drifter Program observations of every drifter that
started or ended in the model domain.

Usage: python -I scripts/get_drifters.py OUT_DIR

Source: GDP hourly dataset v2.01.1 (Elipot et al., NOAA NCEI accession 0248584,
doi:10.25921/x46c-3620), zarr copy in the NOAA Open Data Dissemination bucket
s3://noaa-oar-hourly-gdp-pds/latest/gdp-v2.01.1.zarr (public, no account needed).
Writes OUT_DIR/med_traj.nc (one row per drifter) and OUT_DIR/med_obs.npz (hourly rows).
"""
import xarray as xr, s3fs, numpy as np, sys
OUT = sys.argv[1]
fs = s3fs.S3FileSystem(anon=True)
m = fs.get_mapper("noaa-oar-hourly-gdp-pds/latest/gdp-v2.01.1.zarr")
ds = xr.open_zarr(m, consolidated=True, decode_times=False)
traj = ds[['id','rowsize','start_lon','start_lat','end_lon','end_lat','deploy_date','end_date','drogue_lost_date','typebuoy','DeployingCountry','expno','typedeath']].load()
def inmed(lon, lat):
    # Box used when the data were fetched (the model domain reaches 42E, 47N; nothing
    # of the Mediterranean lies outside this box apart from the Black Sea).
    return (lon > -6) & (lon < 37) & (lat > 30) & (lat < 46)
sel = inmed(traj.start_lon.values, traj.start_lat.values) | inmed(traj.end_lon.values, traj.end_lat.values)
print("traj in med:", sel.sum())
off = np.concatenate([[0], np.cumsum(traj.rowsize.values)])
idx = np.where(sel)[0]
print("obs:", traj.rowsize.values[idx].sum())
traj.isel(traj=idx).to_netcdf(f"{OUT}/med_traj.nc")
parts = {k: [] for k in ['lon','lat','time','ve','vn','drogue_status','err_lon','err_lat','err_ve','err_vn']}
tid=[]
for n,i in enumerate(idx):
    s = slice(int(off[i]), int(off[i+1]))
    for k in parts:
        if k in ds: parts[k].append(ds[k][s].values)
    tid.append(np.full(off[i+1]-off[i], traj.id.values[i]))
    if n%50==0: print(n, len(idx), flush=True)
np.savez_compressed(f"{OUT}/med_obs.npz", id=np.concatenate(tid), **{k: np.concatenate(v) for k,v in parts.items() if v})
print("done")
