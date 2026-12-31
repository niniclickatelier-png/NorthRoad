# Making the assets

The game and both renderers use the prepared files under `public/`. Use
these recipes only for regenerating an asset. They overwrite their listed
outputs. Run from the repository root with the npm dependencies installed.

The Python tools were run with CPython 3.12 on Apple silicon. For example,
`uv venv --python 3.12` and `uv pip install -r tools/requirements.txt` create
a matching environment. The importers use curl and the online source data
listed in [the credits](../public/CREDITS.txt). Cache directories are local.

## Coachwork, luggage and driver

* `.venv/bin/python tools/coachwork/targa.py` builds the body from sections
  in millimetres, traces 128 directions per vertex, bakes the pavement
  contact field, and packs the car with meshoptimizer. Outputs are
  `public/models/targa.glb` and `public/textures/contact.webp`.
  [The 1969 Targa study](coachwork/README.md) documents the datums,
  source drawings and repeatable camera comparisons. The engine lid
  has 13 blades on 16 mm centres, two end rails and five supports.
  The V coordinate identifies the supports. Keep the deck fit in
  `src/coachwork.json` aligned with the blade centres when changing
  the stamping. The generator and runtime both read this file.
  The silencer, tailpipe, straps and sump belong to the same occlusion
  bake. Rebuild the contact field with the car when changing these.
  `src/temporal.js` uses the forged spoke profile in `rolling.py` for
  wheel blur. The 170 mm valve turns with the tyre while the continuous
  lathed rim keeps its highlight.
  Run `node --test tests/targa.test.mjs` against the packed result.
* `node tools/models.mjs` downloads the two suitcase meshes listed in
  `models.json`, verifies the source files and bakes `honey.glb` and
  `claret.glb`. The rack is in `src/automobile.js`. The contours of the
  cases, straps, piping and buckle holes are in `src/luggage.js` and
  `src/belt.js`.
* For the driver, put the [Tevy source rig](https://tevy.dev/models/dog-walker/v1/lod0.glb)
  in `.cache/reference/driver/dog-walker.glb`. The full and light models
  from [Grab3D](https://grab3d.com/models/anatomy/human-head/) go into the
  same directory as `human-head-full.glb` and `human-head-light.glb`. The
  head remesh and UV projection were run with Blender 5.3.1.

```sh
(
  cd .cache/reference/driver
  node ../../../tools/driver/decode.mjs dog-walker
  blender --background --factory-startup --python-exit-code 1 --python ../../../tools/driver/bake.py
)
node tools/driver/pose.mjs
cp .cache/reference/driver/head-normal.glb public/models/portrait.glb
node --test tests/grip.test.mjs tests/intro-hand.test.mjs
```

The pose script retains the shoulder, elbow and wrist centres on the
Coat node. It fits the sleeves, refines the glove mesh and bakes the light
blocked by the fingers and rim. Keep the 188 mm exterior wheel
in `tools/coachwork/rolling.py` aligned with the rest grip. The cockpit
wheel is 184 mm. `src/grip.js` maps the hands into its frame and solves
the arm joints as the driver turns. Use the same `coat.glb` for the sun
pass, the colour pass and the previous frame's motion. The left hand
uses matching local vertex offsets for holding the phone, reaching and
pinching the key. Bake them with the coat after changing `tools/driver/fingers.mjs`
or the grip frames in `src/intro/grasp.js`. See [the opening film](INTRO.md)
for the lower-detail cars, vegetation and mountain assets.

The shift uses the same arm rig. `src/selector.js` solves the dog-leg
gate and the centre of the knob in body coordinates. `src/grip.js` solves
the right wrist from this point and packs finger extension into the spare
bits of the arm side byte. Keep all seven joint matrices in the same order
in the material and sun pass. `src/shifter.js` replaces the fixed stick in
the current shell at load time. If the new shell omits the stick, remove
`removeFixedStick`. Attach the moving lever to the sprung body and call
`lever.update(state)` in every view, including the exterior.

The painted scuttle rolls down behind the windscreen rubber. Keep that
return clear of the cut speaker grille and vents in `src/dash-top.js`.
The brightwork, radio and gauges have separate geometry in `src/fascia.js`
and `src/cabin.js`. The reflections on the veneer and gear knob use the
window openings in `src/cabin-light.js`. Check those relationships with
`node --test tests/cabin.test.mjs tests/targa.test.mjs` after rebuilding.

## Passenger seat

Only the Wishes switch loads `public/models/sofia.glb` and
`public/models/labradoodle.glb`. The fictional character references
were generated with Google Nano Banana 3 and converted into textured
meshes with Meshy 7.5 via fal. The child's upper body joins the
seated outfit, articulated sleeves, hands and booster in
`src/wishes/outfit.js`. The dog uses the full mesh.

To refit the original two meshes, place the local `child.glb` and
`pup.glb` in `recordings/daughter-wishes/references/`, or pass that
source directory as an argument to `node tools/wishes/fit.mjs`. The
tool bakes the bind pose in metres, packs four weights per vertex,
compresses the geometry with meshoptimizer and writes the two GLBs
with embedded 2048 px colour and 1024 px normal maps. New source
sculpts would need new weights and eye coordinates.

Vite also emits versions under `models/mobile/` with 1024 px colour and
512 px normal maps for touch devices and the reduced WebGPU profile.
Both versions keep the same geometry. The game imports the passenger
code and requests the appropriate pair after the drive starts, only
when the switch is on.

The near ranges have 73,000 and 97,450 triangles respectively. Distant
views and the sun share the first 18,000 triangles or fewer of each
index buffer. Keep the joint indices in `fit.mjs` aligned with
`src/wishes/rig.js` and the winding pane mask in `src/finish.js`
aligned with the divider in `tools/coachwork/greenhouse.py`.

`public/sound/bark.mp3` holds three mono takes in 350 ms slots. The
puppy's jaw and the short sound cues share the clock in `play.js`.
Run `node --test tests/wishes.test.mjs` to check the fit and timing.
For triangle intersections with the car, dashboard, lining and door
trim, use `node tools/wishes/clearance.mjs`. Append `--full` to
sample 2,093 poses across 13 speeds. This can take several minutes.
The two preview checks in the README exercise the HUD, roof and cameras.
The desktop check also observes the Web Audio graph with the speakers
silenced. Both paints use a matched lens for comparison. The window
close-ups use the ordinary Portrait controls.

## Roadside encounters

* `.venv/bin/python tools/dial_1984.py` uses FFmpeg and the included
  `public/sound/daybreak.mp3` to rebuild `1984.mp3`. The two pulse
  voices, triangle bass and noise percussion follow the original mix.
* `wayside.mp3` contains a horn, landing, departure and leather creak.
  Keep the source offsets in `src/encounters/foley.js` in sync when
  editing this reel. The drive loads it when road sounds are enabled.
* The [roadside visitors](ENCOUNTERS.md) use the existing models.
  The passing car reuses the opening film's `src/intro/touring.bin`.
  Its driver, the kea's feathers and the sheep's coats use geometry
  assembled in `src/encounters/` when approaching each location.

The opening film has two short recordings of its own, `detents.mp3`
and `turnover.mp3`. See [the film notes](INTRO.md) for timing.

## Land, water and vegetation

These commands fetch and process several gigabytes of survey data. They
cache the large inputs for later runs. The licence and collection links
for the layers are in the [credits](../public/CREDITS.txt). The two local
ambientCG inputs need to be extracted first. Place the unpacked 2K JPG
sets from [Rock027](https://ambientcg.com/view?id=Rock027) and
[Rock051](https://ambientcg.com/view?id=Rock051) in
`.cache/schist/Rock027/` and `.cache/schist/Rock051/`.

```sh
mkdir -p .cache/shots public/models public/terrain public/textures
.venv/bin/python tools/sources.py
.venv/bin/python tools/relief.py
.venv/bin/python tools/dolomites.py
.venv/bin/python tools/talus.py
.venv/bin/python tools/strata.py
.venv/bin/python tools/noise.py
.venv/bin/python tools/chipseal.py
node tools/textures.mjs
node tools/stone.mjs
node tools/weather.mjs
node tools/pasture.mjs
node tools/sprays.mjs
node tools/scrub.mjs
node tools/treeline.mjs
node tools/tussock.mjs
node tools/foam.mjs
```

`chipseal.py` rolls three grades of crushed stone into the surface and
stores the colour and gradients in `seal.webp`. The road shader rotates
the texture and its gradients together. It tiles exactly over each
2,880 m run. The dry seal scatters light diffusely. The live renderer
filters this layer by the distance travelled in one exposure, keeping
the painted lines and the film of water in the spray zone independent.

On the valley floor, `src/terraces.js` extends the tussock and scrub
between the gravel bars. `src/greywacke.js` clips the larger field
stones into three weathered fragments and cuts individual chips along
planes of weakness. `src/debris.js` places a tail of these chips behind
the exposed slabs. A shared wind direction bends the tussock, the
individual blades and the shadows on the surface. The rock shapes,
guide post spacing and meadow placement limits are checked by `npm test`.

The cut in Silver Forest uses a common toe and shoulder profile for
the exposed granite, tufts in the joints and clearance around stems.
`src/forest.js` beds the blocks on the rendered ground triangles.
Opposite the wall, younger trees claim openings in the mature stand.

`src/pine.js` builds four crowns and two index buffers for each. At
distance a pair of intermediate rows on each bough converges onto the
outer rows. The bark follows the same rule around the trunk. Position,
needle coordinates, light and surface normals move together. The
transition stays at a fixed apparent size on the main camera through
changes of render resolution. `tests/woodland.test.mjs` verifies that
the remaining triangles and their attributes match the simpler mesh.
After changing branch shapes, run `node tools/treeline.mjs` to bake
the distant stands from the same crowns.

At the shoreline, the worker keeps a separate list of tall broadleaf
crowns. The four additional tiles ahead use this list to preserve the
tree line across a bay. The next tile replaces it with the complete
stand as the near vegetation streams in. `src/coastal-flora.js` limits
the height of trees at exposed cliff lips and lets them grow taller
on the sheltered face below. `tests/plant-pages.test.mjs` covers the
handoff, late arrivals and the space reserved for local vegetation.

`relief.py` builds the moraine and icefields, traces the gullies with
`channels.py` and fits the quadtree. The three hanging glaciers in
`icefalls.py` are art-directed additions to the measured rock surface.
The approach ridge has two elevated benches. The upper basin fills
behind a rock step, then divides into two outlets around a spur. Gaps
in the lower tongue expose the rock beneath the ice. Those
features, the glacier fronts and the transverse crevasses are part of
the elevation grid before baking sun visibility, slope and sky access.
`icefields.py` uses the aerial imagery to vary snow cover and fine detail.
The western tongue splits where it flows over the break in the underlying
shelf. Displacement depends on the thickness of the ice and local strain.
The finer blue bands in `src/massif.js` use the same flow direction and
fade with projected thickness. `tests/relief.test.mjs` measures the height
of the lip and the depth of individual slots on the final drawing grid.

`headwall.py` builds the higher basin and two stepped hanging glaciers
beyond the valley floor. A limit on the slope extends bedrock downhill
under the front of each icefield. A few exposed ribs interrupt the ice.
The trough is shaped in the coordinate frame of the low sun so the
lip can catch direct light while casting into the gullies beneath it.

`divide.py` shapes the backlit end of the lake in a coordinate system
aligned to the alpine sun. A high ridge and two hanging shelves split
around ribs of bedrock. A slope envelope extends the outcrops down to
the measured surface, and a lower spur interrupts the view across the
water. These features are part of the imagined route. Rebuild with
`relief.py` so that snow cover, horizons and sightlines agree with the
surface. Run `node tools/check-sightlines.mjs` with the dev server up
to compare the visible depth with the entire range drawn.

`eastern.py` sets the first eastern spur into the approach valley. It
uses two parts of the BX15 elevation survey, fitting the divide above
the lower slope registered to Canterbury tile BX15_5000_1009. The
scrub cover, scree and runoff are reclassified on this new relief.

`terminal.py` fits the river moraine and the following spur to the
approach. It registers the BX15 survey to Canterbury tiles
BX15_5000_1008 and BX15_5000_1010. The two-metre channel map also
contains the local contrast of the scrub, the exposed gravel and
the survey footprint. The outer roadside slope folds under the spur
in `src/route.js`. The river colonies in `src/cushions.js` use a
separate patch of ground but share the lake's mesh shadow attribute.
These features are reoriented and rescaled for the fictional road.

`lakeside.py` registers a second part of BX15 to Canterbury tile
BX15_5000_0908 on the far bank. It fits the scree fans and a lower
spur to the lake. The crest and scrub use finer posts from
`skyline.py`. At load time `src/cushions.js` samples the finished
triangles under each colony and projects a shadow onto its incline.
The survey coordinates stay fixed as the road origin moves.

The two-metre `channels` atlas stacks a 2048 × 3072 window of the
approach and a 2048 × 2048 window of the shore. These store local
contrast, gravel exposure and survey weight in RGB.
On BC-capable hardware the last channel is carried in BC7 alpha,
like the ice maps. Run `node tools/check-surfaces.mjs` with the dev
server up to compare the hardware decode to the source images.

The aprons in `piedmont.py` follow
the foot of the east wall. `outwash.py` classifies the channels and bars
from Canterbury tile BX15_5000_1010, then fits them to the head of the
lake. The quadtree header uses quarter posts so the river can have
1.76 × 1.32 m cells without applying that density to the entire range.

`sightlines.py` computes occlusion and `soundings.py` measures depth on
the final triangles, including the folded edges where resolutions differ.
Rebuild `massif.bin`, `bars.jpg`, `sight.bin` and `soundings.webp` together.
The game and both elevation surveys use the sun in `src/daylight.json`
(angles in radians). After changing that sun, run both `relief.py` and
`dolomites.py` to update the two horizon textures. With the dev server up,
`W=1920 node tools/check-sightlines.mjs` compares the depth from the
complete and clipped surveys. The test renders only the mountains.

The inlet just before the loop is in the negative-station portion of
the survey. `headland.py` forms two small ridges during the `moraine.py`
bake, before the normal, horizon and visibility maps. The sightline table
has six numbers per camera volume. It assumes the opaque surface writes
depth even where it is completely hidden by the marine layer. The
atmosphere changes its colour and motion coverage. When changing the
inlet, check both directions across 29.8–32.4 km and the last glimpse
of the bay in Portrait at 140 m on the next lap.

The edge of the Tasman Sea is an angular horizon. `src/light.js` and
`src/water.js` use the same function of viewing direction and height.
The outer water surface blends into it over 817–1660 m. Breakers follow
the shoals, with a second train of whitecaps on the long swell. The
inlet at the end of the drive is sheltered. Check the low horizon at
26.8 km and the view from above the surf at 24.4 km together.

The clouds carry a first distance along the ray. An empty texel
has no reliable distance. Sample through the cloud base first, then
correct the direction with the distance and opacity of that sample.
The small and medium live charts update over 32 strips, the high
chart over 40. All three use the same physical bounds as the film
integrator. Compare the last frame at 7555 m and 13900 m after 24,
48, 64 and 96 frames of travel to see the effect at the cloud edges.

`talus.py` also produces the pasture detail in `.cache/fans/hummocks.png`
for `textures.mjs`. `strata.py` exports displacement samples for the
terrain generator. The
treeline bake needs both spray atlases, and the tussock bake fills the
remaining half of the treeline atlas. Check `npm test` after a rebake.

## Engine and transmission

The five radio masters and the engine, linkage and tyre recordings were
generated with Sound. The normal radio band uses five MP3s.
A mono FLAC bank supplies the car. See [Roadside encounters](#roadside-encounters)
for the hidden track, short effects and film recordings.
The original WAV sessions are private inputs in `.cache/raw/`. With those
inputs, run `bash tools/audio.sh` for the radio or `python3 tools/flat_four.py`
for the car. The latter needs NumPy, SciPy and FFmpeg, and writes both
`public/sound/flat-four.flac` and `src/engine-cuts.json`. Keep them together.
Ordinary builds and playback use the committed files directly.

The mastering script tracks a strong harmonic through each recording,
resamples it in crank angle and crossfades whole four-stroke cycles. It
adds wrap guards for Web Audio's sample-rate conversion. The runtime
keeps the engine voices turning together. Load, overrun and viewpoint
control the balance, filtering and level. Pedal travel and lever position
trigger the short mechanical sounds. The audio clock also supports film
renders through the existing `Sound.update(state, road, time)` call.

The [Porsche parts catalogue](https://www.porscheknowledge.com/wp-content/uploads/2023/03/911-912-1965-1969.pdf#page=331)
and [901 series transmission chart](https://www.blueskymotorsports.com/901%20Series%20Porsche%20Transmission.pdf#page=4)
give the 902/16 tooth counts and 6:29 final drive. The model uses the
car's rolling radius and a [900 RPM idle](https://www.stoddard.com/technical-articles/356-tune-up-specifications).
Shift times, the torque curve, anti-stall clutch and chassis response are
game tuning. The route remains forward-only.

For an intro, call `drive.ignite()` once when the key turns. Keep the same
sound context across the loading cover and start ticking the drive at that
point. `Drive` otherwise starts rolling for chapter cuts and the film tools.
The 240 Hz state holds the selected gear (0 is neutral), `shiftFrom`,
`shiftTo`, `shiftId` and normalised `shift` (1 at rest). The shared `gate`
in `src/gearbox.js` times the lever, hand and clutch. Body motion already
includes the mount response in `bob` and `nod`. The camera uses `surge` in
metres. Avoid applying those offsets twice.

Run the checks with an isolated Vite server. The mix check needs FFmpeg
and writes WAVs and telemetry to `.cache/engine/`. The driving check needs
Chrome with WebGPU. `URL_BASE` overrides the server for either script.

```sh
npx vite --host 127.0.0.1 --port 4217 --strictPort
# In a second terminal
node tools/check-engine.mjs
WEBKIT=1 OUT=.cache/webkit node tools/check-engine.mjs  # optional Playwright WebKit
node tools/check-shift.mjs
TOUCH=1 OUT=.cache/touch-shift node tools/check-shift.mjs
```
