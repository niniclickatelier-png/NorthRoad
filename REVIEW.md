# Endless Road — Southern Alps

[Open the drive](https://endlessroad-alps.vercel.app/) · [Compare full frames](film/frames.jpg) · [Inspect 1:1 crops](film/sampling.jpg)

The road runs from a tussock valley to the coast. It is a fictional drive. The ice, drainage and scree draw on New Zealand survey data. The limestone spires draw on survey data from Sassolungo. The road alignment, scale changes and order of the views were composed for the drive.

## The v2 opening and cockpit

[Eight eras of the same curve](film/evolution.jpg) · [Phone, key and windscreen](film/reveal.jpg) · [Six angles of the shell](film/studio.jpg)

The opening sheets sample the 57-second replay at 24 fps, from the first disk read to the view through the windscreen. The six studio angles leave the driver, rack and luggage off to show the wings, roof, glass and engine lid. The [body study](tools/coachwork/README.md) records dimensions and comparisons against the photographs. To reproduce the opening, see [the film notes](tools/INTRO.md).

## How to read the v1 comparisons

Each row shows the same camera and station. The first column uses the offline film renderer. The other two use the live renderer after 24 moving exposures. One samples a 1920 × 1080 primary image. The other samples 960 × 540 before reconstructing a 1920 × 1080 picture. The live captions come from the render traces. The game adjusts sampling between these limits under load on a 1080p display at High.

The film integrates subframes across a 1/48 second shutter, including the moving car, lens jitter, depth of field and the apparent disc of the sun. The live renderer reconstructs a sharp history, then integrates movement from the visible surfaces. It treats spinning wheel spokes, the shadow of the car and the two mirrors separately. Very fine details that become visible between exposures are harder to recover in motion. You can record a local movie with `npm run reel` as described in the [rendering notes](README.md#rendering-and-checks).

For a closer look, follow the road along the [lake terrace](film/terrace.jpg), past the [waterfall](film/cascade.jpg) and out onto the [braided river](film/braids.jpg). Inside the car, compare the [wide dashboard view](film/dashboard.jpg) with the [individual gauges](film/gauges.jpg).

## The 14 visual checks

| | Detail | What to look for | Gallery |
|---|---|---|---|
| 1 | 912 Targa | Early narrow wings, a brushed hoop, black removable panel, bright bumpers and five polished wheel petals. The body was built for this game from cross sections and period dimensions. | [Profile](film/profile.jpg) · [Rear](film/rear.jpg) |
| 2 | Paint | Light Ivory 6804 is the default. Sand Beige 6807 is in Settings. The clearcoat catches the sky and road, with a broader reflection near the dusty lower panels. Both hues are estimates from photographs and period swatches. | [Ivory](film/front.jpg) · [Beige](film/beige.jpg) |
| 3 | Lamps | The lens flutes break up the reflection of the bulb and internal shield. The upper rim picks up bright sky. | [Lamp](film/lamp.jpg) · [Tunnel](film/tunnel.jpg) |
| 4 | Glass | Look through the windscreen at the seats and driver. The rear window wraps around to the hoop. The reflections change as the camera travels along the wing. | [Wing](film/wing.jpg) · [Cockpit](film/cockpit.jpg) |
| 5 | Luggage | Two worn leather cases on wood slats. Follow the punched straps through the brass buckles and around the bright rack. | [Cases](film/luggage.jpg) · [Buckles](film/buckles.jpg) |
| 6 | Ground contact | Tyres rest on the crown of the road. The underbody has baked occlusion, the wheels and body cast a moving shadow, and short-range depth sampling picks up nearby contacts. | [Sweep](film/sweep.jpg) · [Side](film/side.jpg) |
| 7 | Tussock | Variable blade height, straw tips, dark bases and bare gravel alternate with pockets of scrub and angular blocks. | [Valley floor](film/tussock.jpg) · [Approach](film/ascent.jpg) |
| 8 | Trees | The high valley stays open. In the forest, individual crowns use branching needle sprays with simpler silhouettes in the distance. | [Valley](film/valley.jpg) · [Forest](film/forest.jpg) |
| 9 | Cliffs | Compare the near fractured faces and fine scree with the shaded spur across the water. The material is projected in three dimensions. | [Rock cut](film/cliffs.jpg) · [Scree](film/scree.jpg) |
| 10 | Glacial water | The bed depth, suspended silt, ripples and reflected ridges affect the lake colour. Whitewater forms downstream of boulders. | [Shore](film/shore.jpg) · [River](film/river.jpg) · [Delta](film/delta.jpg) |
| 11 | Snow | Folds of ice in the hanging glacier, snow retained on ledges and blue shade in the crevices. | [Icefall](film/icefall.jpg) · [High pass](film/snow.jpg) |
| 12 | Road | Light chip seal, broken repairs, wheel tracks, crisp paint and patches of damp aggregate near falling water. | [Bonnet](film/road.jpg) · [Spray](film/mist.jpg) |
| 13 | Sun and bounce | Car, roadside and terrain use three local shadow maps with an additional ridge shadow. The light field integrates 128 directions in batches of 32. The first tunnel shows the transition from skylight to overhead lamps. | [Opening](film/opening.jpg) · [Tunnel mouth](film/portal.jpg) |
| 14 | Film response | Compare the ivory highlights at the lake with the ocean at dusk. The two renderers share exposure, the AgX response, glare, gentle falloff toward the corners and fine grain. | [Lake](film/lake.jpg) · [Ocean](film/ocean.jpg) · [Dusk](film/dusk.jpg) |

## Reference material

Denis’s Mount Cook road, Hooker River and tussock photographs are the main colour and scale references. The [1969 Targa photographs](https://www.elferspot.com/de/fahrzeug/porsche-912-1969-2881989/) and [Porsche colour chart](https://files.porsche.com/f/332100/55be39a8dd/911-f-1969-colour-information-de-int-fr-it.pdf) informed the car. The private comparison sheets stay on the development machine. See the [data and asset credits](public/CREDITS.txt) and [preparation notes](tools/ASSETS.md) for the sources used inside the game.
