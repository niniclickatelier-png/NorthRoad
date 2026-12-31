# The 1969 Targa

The target is the narrow long-wheelbase 912 with a glass back window,
a removable black panel, a plain brushed hoop and the optional six-inch
forged wheels. The chrome bumper guards are a trim choice. The ivory
car in the main photo set has a clean front bumper.

## Dimensions and sources

The section builder uses millimetres. X points to the driver's right,
Y points up and negative Z points forward. The origin is halfway between
the axles at the nominal road plane. The packed car and the lengths in
[`coachwork.json`](../../src/coachwork.json) use metres. Read that file
for wheel pivots, tyre radii, mirror and headlamp axes,
rack mount positions and the grille fit.

| Datum | Target, mm | Basis |
| --- | ---: | --- |
| Wheelbase | 2268 | [FIA form 606, p. 5](https://historicdb.fia.com/sites/default/files/car_attachment/1601036701/homologation_form_number_606_group_3.pdf#page=5) |
| Length including guards | 4163 | [FIA form 606, p. 5](https://historicdb.fia.com/sites/default/files/car_attachment/1601036701/homologation_form_number_606_group_3.pdf#page=5) |
| Painted body width | 1610 | [FIA form 606, p. 5](https://historicdb.fia.com/sites/default/files/car_attachment/1601036701/homologation_form_number_606_group_3.pdf#page=5) |
| Roof height from the datum | 1320 | [FIA form 606, p. 5](https://historicdb.fia.com/sites/default/files/car_attachment/1601036701/homologation_form_number_606_group_3.pdf#page=5) |
| Front and rear tracks | 1374 / 1355 | [FIA form 606, p. 12, 6J x 15 option](https://historicdb.fia.com/sites/default/files/car_attachment/1601036701/homologation_form_number_606_group_3.pdf#page=12) |
| Tyre section and outside diameter | 196 / 650 | [Porsche supplement, 185/70 VR 15](https://pca-chicago.org/wp-content/uploads/2024/02/911Supplement-15.pdf#page=59) |
| Headlamp spacing | 1233 | [Targa repair drawing B 93](https://cdn.webshopapp.com/shops/269346/files/330090687/911-targa-body.pdf) |
| Width at the front feet of the hoop | 1356 | [Targa repair drawing B 93](https://cdn.webshopapp.com/shops/269346/files/330090687/911-targa-body.pdf) |
| Front and rear overhangs | 898 / 997 | Model estimates at the guard tips |

The FIA form covers the 912 coupe. The [March 1969 comparison](https://s3.amazonaws.com/amv-prod-cad-assets/files/1969-porsche-912-vs-911t-targa-911e-911sthe-1969-porsches-specs-mar-1969.pdf)
provides a cross-check on the 912 and 911 Targa family. Use the earlier
Targa repair sheet for transverse measurements only. The overhangs on
[the workshop sheet](https://pca-chicago.org/wp-content/uploads/2024/02/911Supplement-15.pdf#page=125) add up to 25 mm too much
with this wheelbase. Keep the overall length fixed. The split follows the
[side drawing](https://htcansw.org.au/wp-content/uploads/2019/09/2000-Specification-Sheet-Porsche-911-S-Nc.pdf#page=8), photographs and guard shape approximately.

The studio hub is 320 mm above the datum. At rest on a flat road the game
lowers the car by 3 mm, embedding 8 mm of the round 325 mm radius tread.
The 314 mm rolling radius controls wheel speed and blur. These are distinct
from the radius of a fully laden, deflected tyre.

## What changed from v1.0

These are **measurements of the packed meshes** in mm. The dimensional
sources above constrain the car. The smaller surface adjustments come
from the photo comparisons below.

| Feature | v1.0 | Revised | What changed |
| --- | ---: | ---: | --- |
| Wheelbase | 2268 | 2268 | The axle separation was already correct |
| Overall length with guards | 4117.5 | 4163 | The front stopped short. Front and rear overhangs now measure 898 and 997 |
| Painted body width | 1616.6 | 1610 | Trimmed excess flare at the rear shoulders |
| Front and rear tracks | 1366 / 1346 | 1374 / 1355 | Located the six-inch wheels on the wider option |
| Arch lip above each axle | 678 / 678 | 662 / 660 | Reduced the large gap above the tyres. The static hub centre rose from 318 to 320 |
| Bonnet centre at Z = −1800 | 560 | 598 | Raised the front of the bonnet to remove a pronounced dip |
| Wing at X = 622, Z = −1610 | 804 | 787 | Lowered the overfull crown above the lamp |
| Headlight centres, X / Y / Z | ±613 / 665 / −1787 | ±616.5 / 659 / −1740 | Moved the sockets aft, down and apart. Retained the original axis at about 26° above horizontal |
| Windscreen Z at X = 576, Y = 1035 | −370 | −312 | Brought the outer corners back into the curved A-pillars |
| Rear window Z at X = 576, Y = 1035 | 1167 | 994 | Wrapped the glass further forward around the sides of the hoop |
| Central engine lid at Z = 2035 | 571 | 632 | Lifted the tail where the fastback turned down too abruptly |
| Rear edge of the grille, Z | 1704 | 1730 | Carried the grille farther down the revised engine lid |
| Red lamp panel, vertical extent | 426–534 | 497–592 | Raised and slimmed the rear lights above the new bumper returns |

The winding glass and fixed quarterlight now meet at a straight divider.
The leading edge of the brushed band, rubber foot, roof and curved rear
glass share section points. The door skin rolls into the sill below the
beltline and the rear wing runs into the light housing. The lamp axis,
arched wheel opening, glass wrap, steering clearance and luggage contact
are checked against [the exported model](../../tests/targa.test.mjs).

## Repeating the checks

Use the [asset recipe](../ASSETS.md) to rebuild after editing the sections.
The checks below need the packed model, npm dependencies and an installed
Google Chrome. Run them from the repository root. They use local files and
require no running server or photo downloads.

```sh
node --test tests/targa.test.mjs
node tools/coachwork/views.mjs
node tools/coachwork/views.mjs .cache/coach/current public/models/targa.glb tools/coachwork/poses.json
git show v1.0:public/models/targa.glb > .cache/coach/v1.glb
node tools/coachwork/views.mjs .cache/coach/release .cache/coach/v1.glb tools/coachwork/poses.json
```

The default set in `.cache/coach/views` includes side, top, front and
rear orthographic views at 400 px per metre and two perspective views at
a 14.6 degree vertical field of view. The studio uses neutral materials,
omits the rack, plates and driver, and saves a colour image and a mask
per view. Inspect real reflections, optics and emblems in the game.

[`poses.json`](poses.json) holds fixed camera-to-world matrices in Three.js
column order and vertical fields of view in degrees. The original lenses
are unknown. Six poses share a fit to body landmarks and wheel positions
on [Boxer Motor / Preppo's ivory 1969 912](https://www.elferspot.com/de/fahrzeug/porsche-912-1969-2881989/).
`far` adds a lower front angle. `top` uses a separate roof-off
[1970 911 E Targa](https://www.classicdriver.com/en/car/porsche/911/1970/1112400) for the plan shape.
It is right-hand drive. The game car is left-hand drive.
`elevated` adds a roof-off [1969 911 S Targa](https://www.rnrclassics.be/nl/wagens/19297-1969-porsche-911-s-targa).
That camera was estimated from the lower body, lamps, hubs and door
handle, leaving the glass and hoop out of the fit. The turned front
wheel and different trim make this a visual check only.

[`profiles.json`](profiles.json) contains measured upper-edge pixel
coordinates for side views as `[x, y]` and outer edges for the front
and rear as `[y, left, right]`. The origin is at the top left. A hand
trace constrained a search for the strongest nearby gradient. A `null`
entry excludes a door mirror. The script compares these observations
with the first half-covered pixel of the model mask, interpolating
between columns for side views and between rows for the end views.
It reports mean absolute and root-mean-square errors in pixels at each
photograph's original size. Keep the cameras fixed between models
and compare **within each row**.

| View | Image width | Samples | v1.0 mean | Revised mean |
| --- | ---: | ---: | ---: | ---: |
| `side` / ivory 912, shared fit | 1800 | 214 | 7.72 | 4.66 |
| `front` / ivory 912, shared fit | 1800 | 325 | 13.20 | 3.24 |
| `rear` / ivory 912, shared fit | 1800 | 337 | 27.85 | 6.48 |
| `rims` / same 912, camera fitted to wheel edges | 1800 | 214 | 6.85 | 5.60 |
| [`silver` / closed 1969 911 E](https://rmsothebys.com/auctions/sm23/lots/p0071-1969-porsche-911-e-targa/) | 960 | 204 | 7.88 | 6.67 |
| [`polo` / open 1969 911 E](https://smclassiccars.com/porsche/711916-1969-porsche-911-convertible-red-rwd-manual-911e-targa.html) | 1200 | 178 | 9.71 | 7.32 |

The extra 911 E profiles use the wheels to align the cameras and omit
obstructions and the open roof gap. The main fit leaves a visible difference
at the far front wing. The upper band and its rear seal now taper inward,
with the luggage feet moved 20 mm per side to keep bearing on the steel.
The widest part of the rear shoulders still sits a little high in the
end view. The windscreen appears forward on the 911 E checks.
Lens, ride height, trim and the choice of visible edge affect these
values. Use the photographs to judge shape and the packed geometry
tests to check dimensions and clearance.
