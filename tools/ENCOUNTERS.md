# Along the road

Spoilers for Endless Road. For a solo drive, switch **Roadside encounters** off in Settings. That preference survives a reload. The hidden station is always a manual choice.

## Short drives

Run `npm run build` and `npm run preview` from the project root. Each link starts a normal drive shortly before the action. The first lap has one crossing and one meeting. They can move to other bends on later laps.

* [Overlook](http://localhost:4180/?intro=0&s=6280&view=0) · Open the Targa roof with **G**. Press **R** for sustained manual control, hold **S** to a complete stop outside a tunnel and wait about 20 seconds. Cinema moves in to see a kea land on the rear rail, pull the cream case’s leather strap twice and look up. Tap **W** to send it flying. Closing the roof or rolling away works too. **R** returns you to cruise.
* [Radio](http://localhost:4180/?intro=0&s=6400&view=1) · Press **N** once past *Afterglow*. On a fresh drive, **Shift + N** takes you from *First Light* to *Afterglow* in one step. The next detent plays *First Light · 1984* on a loop and changes the picture across all seven cameras. **N** or **Shift + N** returns to the regular band. Pausing the music leaves the dial where you set it. In Driver view tap the left or right side of the radio scale to tune.
* [Lakeside](http://localhost:4180/?intro=0&s=8704&view=0) · Flash the approaching 911 with **L** before it draws level. The driver answers with a flash and a wave. Stay quiet on a second trip to see the caption. Facing away throughout the approach skips the reminder.
* [Valley bend](http://localhost:4180/?intro=0&s=2015&view=0) · Let the car yield. Press **B** as the sheep cross. The closest one stops to look at you for two seconds. Repeated honks won't keep it there. Cruise continues once the last sheep clears the road. Manual driving keeps its manual setting.

Press the left stick to flash and the right stick to honk. In Driver view the headlight switch and wheel centre also work. On touchscreens, a small button appears when there's a chance to interact. You can use it while holding a driving gesture with the other hand.

## Checks

```sh
npm test
URL_BASE=http://127.0.0.1:4180/ node tools/check-encounters.mjs
PHONE=1 URL_BASE=http://127.0.0.1:4180/ node tools/check-encounters.mjs
WEBKIT=1 URL_BASE=http://127.0.0.1:4180/ node tools/check-encounters.mjs
WEBKIT=1 PHONE= URL_BASE=http://127.0.0.1:4180/ node tools/check-encounters.mjs
```

The browser checks use local Chrome and Playwright WebKit. Each takes a full stop, a real-time wait for the kea, a replay, a crossing and two passes. They test the physical dash targets, the switch in Settings and the sounds reaching Web Audio. The phone checks rotate the viewport. Chrome also tests a second thumb on the horn while braking. Screenshots go to `.cache/encounters/check/` unless you set `OUT`.

Each visitor loads on approach. The renderer prepares shaders for both the main camera and reflections while the model is off screen. The browser checks count all three models and fail if a visitor needs a new synchronous pipeline during the shot.

The 1984 check samples the displayed picture in both orientations on touchscreens. At least 98% of the samples must belong to the eight-bit palette. This catches smoothing when a browser stretches the Low quality canvas to fill a high-density screen. Replay should restore normal scaling for the film, then bring back the sharp pixels until you retune.

The simulation in [visits.js](../src/encounters/visits.js) advances on the car's fixed clock. A pause freezes it. Seeking clears the visitors and chooses sites for the new lap. [cast.js](../src/encounters/cast.js) requests each actor only on approach, after the opening film. If an actor can't load in time, the car continues through an empty stretch of road. [The tests](../tests/encounters.test.mjs) cover this fallback, separation at the mirrors, a held accelerator, an interrupted arrival, the two leather pulls and different display rates.
