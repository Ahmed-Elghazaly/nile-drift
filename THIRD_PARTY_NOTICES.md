# Third-party data

The app's code is MIT-licensed (see LICENSE). The data files in `public/data` and the results in `docs/*.json` are
derived from the following sources, under their own terms.

## ARCO-OCEAN (OGS)

Source of `public/data/fields/*.ndf`. ARCO-OCEAN dataset, Istituto Nazionale di Oceanografia e di Geofisica
Sperimentale (OGS), doi:10.5281/zenodo.17751608, Registry of Open Data on AWS `s3://ogs-arco-ocean`.
Licence: Creative Commons Attribution 4.0 International (CC BY 4.0). Changes made here: cropped to 6° W–42° E,
30–47° N, surface level only, land cells filled from wet neighbours, nodes unused at sea set to zero, quantised to
int16 (docs/DATA.md).

ARCO-OCEAN itself contains:

- **GLORYS12** global ocean physics reanalysis (currents) and **WAVERYS** global ocean waves reanalysis (Stokes
  drift): "Generated using E.U. Copernicus Marine Service Information", doi:10.48670/moi-00021 and
  doi:10.48670/moi-00022.
- **ERA5** (winds): Hersbach, H., et al. (2020), The ERA5 global reanalysis, Q. J. R. Meteorol. Soc. 146, 1999–2049,
  doi:10.1002/qj.3803; Copernicus Climate Change Service (C3S) Climate Data Store, doi:10.24381/cds.adbb2d47.
  "Contains modified Copernicus Climate Change Service information." Neither the European Commission nor ECMWF is
  responsible for any use that may be made of the Copernicus information or data it contains.

## NOAA Global Drifter Program

Source of `public/data/buoys.json` and of the accuracy checks. Elipot, S., A. Sykulski, R. Lumpkin, L. Centurioni
and M. Pazos: Hourly location, current velocity, and temperature collected from Global Drifter Program drifters
world-wide, v2.01.1. NOAA National Centers for Environmental Information, doi:10.25921/x46c-3620. Read from the NOAA
Open Data Dissemination bucket `s3://noaa-oar-hourly-gdp-pds`. A work of the U.S. Government; no restrictions on use.

## Natural Earth

Source of `public/data/land.bin`, `public/data/outlines.json` and `src/data/countries.json`. Natural Earth 1:10m
Cultural Vectors, Admin 0 – Countries. Public domain (naturalearthdata.com). Names and borders are Natural Earth's
default ("de facto") view and do not represent any position of this project.

## Published methods

- Wagner, T. J. W., I. Eisenman, A. M. Ceroli and N. C. Constantinou (2022): How winds and ocean currents influence
  the drift of floating objects. J. Phys. Oceanogr. 52, 907–916, doi:10.1175/JPO-D-20-0275.1 (wind factor).
- Liu, Y., and R. H. Weisberg (2011): J. Geophys. Res. 116, C09013, doi:10.1029/2010JC006837 (skill score).
