# How much the wind pushes a bottle

A floating object moves with the water plus a small fraction of the wind, its **wind factor** (also called windage
or leeway). Everything else in this app comes from measured data. This one number doesn't, for bottles, and it
matters: in a 7 m/s breeze, 1 % of the wind is 6 km a day.

## The one measured case: real drifters

For drifters that had lost their sea anchor, the factor was **fitted** on half of the drifters and tested on the
other half (docs/ACCURACY.md). The best combination was half of the wave Stokes drift plus 0.5 % of the wind;
"full Stokes drift and no extra wind" was almost as good. That is the "Drifter buoy" choice in the app.

## Glass and plastic bottles: worked out from physics

We use the result of Wagner, Eisenman, Ceroli & Constantinou (2022), _How winds and ocean currents influence the
drift of floating objects_, J. Phys. Oceanogr. 52, 907–916, doi:10.1175/JPO-D-20-0275.1. When form drag dominates
(their "sliver" limit, Eq. 9), the drag of the air on the part above water balances the drag of the water on the part
below it, which gives

```
γ = √(ρ_air / ρ_water) · √( (C_air / C_water) · b / d )
```

where b is the height above the waterline and d the depth below it. Wagner et al. found C_air/C_water = 1.4 in a
flume, 1.44 for icebergs and about 1.7 for mangrove seeds; we use the range 1.0 to 1.7.

A bottle lies on its side, so we treat it as a horizontal cylinder. Archimedes fixes how much of the circle is under
water: the submerged fraction of the cross-section equals the bottle's mean density divided by sea water's
(1025 kg/m³). Solving `(θ − sin θ) / 2π = fraction` for the submerged angle θ gives the draft
d = r (1 − cos(θ/2)) and the freeboard b = 2r − d (`src/core/windage.ts`).

**Our own assumption.** The formula needs the wind that actually hits the bottle, a few centimetres above the sea,
which is weaker than the 10 m wind in the data. We scale by a neutral logarithmic profile,
U(z)/U(10 m) = ln(z/z₀) / ln(10/z₀), at half the freeboard, with sea-surface roughness z₀ between 0.1 and 1 mm.
This is standard boundary-layer physics, but nobody has checked it on bottles.

| Bottle                             | Mass         | Outside volume | Diameter | Under water | Wind factor    |
| ---------------------------------- | ------------ | -------------- | -------- | ----------- | -------------- |
| Corked 75 cl glass wine bottle     | 0.40–0.70 kg | 0.93–1.00 l    | 7.6 cm   | 39–73 %     | 0.6 % – 2.5 %  |
| Empty, capped 1.5 l plastic bottle | 25–40 g      | 1.5–1.6 l      | 9 cm     | 1.5–2.6 %   | 5.4 % – 11.1 % |

Each simulated bottle draws its factor uniformly from the range; the best-guess bottle gets the middle.

## What this leaves out

- Bottles don't lie perfectly flat: a heavy base tilts the neck up, changing b and d.
- Waves wash over a low-floating bottle and sometimes shelter it, and a high-floating one can be blown sideways
  ("leeway angle"). The model pushes it straight downwind.
- The plastic numbers are for an empty bottle. With water inside it floats lower and the factor drops fast.

In short: the glass and plastic ranges are informed estimates, labelled as such in the app. The drifter setting is
the only one checked against reality.
