# Opening film

The disk prompt loads the bend at Lake Pūkaki. The camera, mountain
outline, wheel centres and roof luggage stay in the same part of the
picture as the rendering changes. The last take hands control to the
driver at 6,532.78 m. The game never downloads a movie.

## The cut

These times are for the 57-second replay and frame captures. The opening adjusts the early eras to the current load.

| Seconds | Picture |
| --- | --- |
| 0–2.5 | Green DOS prompt, blinking cursor, disk seeks and a short ready beep |
| 2.5–8.5 | A point blooms into white phosphor lines, roadside posts and the Targa outline |
| 8.5–13.75 | Eight-bit sprites and a limited palette |
| 13.75–19 | Sixteen-bit scanlines, layered peaks, lake and pines |
| 19–24.25 | A wireframe sweep reveals the flat-shaded 3D car |
| 24.25–29.5 | Vertex lighting, coarse UV interpolation, snapped geometry and unfiltered textures |
| 29.5–34.75 | Smooth bodywork, filtered textures, cube reflections and distance fog |
| 34.75–40 | Moving shadows, foliage, surface normals and a reflected lake |
| 40, 41.625, 43.25, 44.875, 46.5 | Surface response, reflections, shadows, air and water, then film colour |
| 48.5–57 | The phone pulls away, the left hand turns the key, the driver looks up and cruise begins |

[`timeline.js`](../src/intro/timeline.js) owns captions, focus pulls, cue
times and the 24 fps grid. Edit times there. There are seven historic
cards and five brief modern cards. The last fades before the bezel appears.
The year identifies the graphic style. These are original scenes.

The HTML paints the green prompt before any bundle arrives. The boot
uses an original bitmap alphabet. Its disk indicator follows the sound
cues for 60 frames. The real loading meter and Skip follow the state
of the game. Audio joins the current frame if a gesture is required.
The early scenes run in a worker with two transferable canvases.
There is a local path for browsers
without transfer support. The 3D epochs import WebGL2 only after the
sprites begin. On a graphics context failure the raster road keeps moving.
[`bend.js`](../src/intro/bend.js) projects the survey and provides a common
chase lens for the historic road and the live shot.

The game prepares its normal renderer and route in parallel. The loading
meter unlocks Skip after the selected first view has actually rendered.
The percentage counts the work needed for that first view. The visible
countdown follows [the film clock](../src/intro/pace.js) through the first
driving frame. The two differ because a player can skip the rest of the film.

The loader samples delivered bytes across concurrent requests, excludes
cache hits and accounts for the artwork fetched by the animation worker.
The last preflight at the selected quality supplies a starting estimate.
As terrain and shader batches finish, measured progress replaces that
estimate. The clock also budgets for the lake survey and cockpit passes.
The timer reads “Estimating…” until it has a measurement. It returns to
that state during a stall while road motion continues.
Only the document clock can cut to the next era. If world assembly stalls
that clock, the worker advances the current drawing independently. A
late clock update cannot unwind the drawing or shorten the next caption.
The worker schedules a drawing every 1/24 second. With sound enabled,
the drive's audio worklet can wake it directly over a MessageChannel,
even during a long task on the page. This uses the player's existing
audio context. It never changes the mix or sets the film time. The
worker returns the connection on a skip or at the first live shot.
While the Alps and cockpit are on screen, a temporary listener on that
same port wakes the live renderer. Closing the film removes the listener
without disturbing the drive. Replays reuse the worklet.

With sound off or worklets unavailable, the drive's sleeping clock
supplies extra wake-ups if presentation callbacks arrive late. The
worker splits its waits when the OS delays a full 8.33 ms sleep. It
returns to a single wait per tick when the timer is punctual. Browsers
without shared memory use timeouts. All sources share one deadline
and one drawing slot. A long stall resets the
deadline. A hidden tab stops both the worker clock and the film clock.
The illustrated route notes remain available with `?intro=0`, a direct
view or location, or reduced motion.

## Camera and cockpit

[`take.js`](../src/intro/take.js) borrows the live renderer. It owns the
temporary optical settings and restores all five layers on exit. At the
cut into the cabin, a second lens keeps the chase moving on the handset.
The parked car stays still. The phone samples linear light, so the same
lens and film pass develop both images together.

The normal path exposes the brief phone sequence on the local GPU during
the earlier epochs. When there's time in hand, it submits one frame at
a time at roughly 10 Hz. A packed HDR strip uses at most 96 MiB on desktop or
10 MiB on mobile. Its frame sizes follow the projected display. Resizing
or losing access to the extra storage uses a live second lens instead.
Skip cancels remaining preparation. A replay leaves the current Drive
object and its station untouched.

The lake survey is requested at the 1984 cut and camera preparation
starts at the 1992 cut, subject to drive readiness. On phones both wait at
least 1.8 seconds after readiness to keep an immediate Skip responsive.
The title worker releases its GL context on Skip or the first live cut.
At 38.3 seconds on the master clock the live renderer draws five frames behind the HD scene and
holds the first modern view for the cut. Each draw completes before the
next starts. Two slow samples can reduce render scale in time for the
first click. A single cold draw leaves the selected quality alone.

[`reveal.js`](../src/intro/reveal.js) authors the eye, handset and
left wrist in car coordinates. The removable roof, wheel and steering
column share the driving rig. `state.intro` exists only on film poses.

* `device` contains the handset transform, display brightness and glass blend.
* `leftHand` supplies the wrist, orientation, finger offsets and blend strength.
  Steering solves the pose first. The prop grip modifies only joints 0, 1
  and 4. The right palm at 5, additional finger joints and the steering
  shaft are independent. All three GPU passes share the arm slot count.
* `ignition` drives the lock, fob, indicators and local gauge animation.
  `contacts` marks events on the original 15-second pose clock. Use
  `poseTime` for the hand and eye, and `cabinSeconds` to place sounds and
  chapters on the film clock. The motions run at twice their original
  speed except from crank to key release. This preserves the recorded
  1.255 seconds between crank and firing at natural pitch. Handoff occurs
  4.865 seconds after crank, with the live engine warm. The phone cache
  indexes 43 frames by playback time. The radio resumes on exit.

During warm-up a small HDR cube captures the steering column, glove and
side window once, as seen from the lock. Only the key assembly uses it.
The exterior probe still drives the rest of the brightwork. The key ring
and stitched leather fob pivot from the eye in the bow through all four
barrel positions.

The left and right door cards differ. The driver's low pull leaves space
for the sleeve, and the passenger has a tall grab handle. The packed
glove and cuff are checked against the driver door hardware at 24 fps
in [the hand tests](../tests/intro-hand.test.mjs). The handset settles
on the thigh after the fingers withdraw from its underside.

The ordinary steering input, shifter geometry and drive simulation stay
independent of this sequence. The left hand returns to the wheel and the
camera reaches the normal Driver lens before cruise moves the car.
The parked shot uses a private Drive. Only a first viewing that runs to
completion calls `atRest` on the player's Drive. The controls fade up
2.4 seconds after the handoff, or immediately on user input. Skipping
and returning from a replay show the controls straight away.

### Integration with a manual drivetrain

* Keep the driving camera in `driverView(aspect, state)`. Both the last head
  movement and the next frame in `Director` use the same lens. Pass
  the car state to both calls. The presence of a shift phase selects
  a wider portrait composition with space for the moving lever. The
  phase value never pans the camera. Below 0.65 width to height, the eye
  moves back and up to retain the tachometer without looking through
  the driver's sleeve. Apply any motion of the driver
  relative to the seat after the fixed lens is set.
* In `cabin.js`, a moving lever replaces the static knob and `knobTex`.
  Keep the lever's own update outside the cockpit visibility check.
  The film only needs `handset`, `captureLock` and the normal steering rig.
* If the driving rig uses another matrix for the right fingers, set
  `armSlots` in `grip.js` to seven, keeping `arm` exported. Initialise the
  right finger weights before the GPU uploads the coat. Solve the drive
  first, then run `propGrip` and retain both the current and previous
  left-hand blends. The shadow pass packs these after the joint matrices.
* When the drive supplies `ignite()`, that method owns the neutral gear
  and clutch. The cut transfers the elapsed key time and last dial reading.
  The mix uses a single master bus. The phone plays the cruise loop from
  the same flat-four bank that the drive uses. If the bank is unavailable,
  the quieter arcade sound continues until the phone dips. The timed
  turnover recording follows the key. The live drive comes in at idle.

## Rebuilding assets

The repository contains the ready-to-use files. Rebuild the relevant
part after changing the source survey, texture sets or Targa. The
[driver recipe](ASSETS.md#coachwork-luggage-and-driver) covers the glove
and its three poses.

```sh
node tools/intro-divide.mjs        # divide.bin and firn.jpg
node tools/intro-atlas.mjs         # slate.jpg and shoots.jpg
node tools/coachwork/touring.mjs  # touring.bin from the packed Targa
```

## Inspecting the film

With `npm run dev` running, use `?rehearse` to hold the opening.
`await roadIntro.seek(19.125)` shows the wireframe. Wait until
`roadIntro.ready` is true for times from 40 seconds onward.
`roadIntro.play()` resumes. Add `&preroll` to test the phone strip.
A normal launch has no seek control.

```sh
node --test tests/intro*.test.mjs
node tools/study-epochs.mjs 0 1.6 2.5 5 8 10 16 19.125 21 26 32 37
node tools/check-leader.mjs        # production preview on port 4192
node tools/check-intro-pacing.mjs  # shared Chrome link at 300, 64 and 4 Mbps
PROFILES=recover,drop,dip,blocked node tools/check-intro-pacing.mjs
node tools/check-intro-stream.mjs  # same preview, slow first load and warm replay
node tools/check-intro-cadence.mjs # same preview, composited motion in each historical era
node tools/check-intro-cadence.mjs --sound
node tools/check-intro-cadence.mjs --local --quick --sound
node tools/check-intro.mjs --skip
node tools/check-intro.mjs --watch
node tools/check-intro.mjs --trace
W=390 H=844 TOUCH=1 QUALITY=low node tools/check-intro.mjs --preroll
WEBKIT=1 W=390 H=844 TOUCH=1 QUALITY=low node tools/check-intro.mjs --preroll
TIMES='41 49 56' node tools/check-intro.mjs --preroll --stress
W=1920 node tools/check-intro.mjs --pace
W=1920 node tools/check-intro.mjs --pace --silent
```

The leader check holds all scripts and stylesheets and measures the first
paint with three simulated network profiles. It needs Chrome and a local
production build. The stream check holds back the Targa, rotates a narrow
touchscreen during the first cut and checks for repeat downloads on reload.
The WebKit command needs Playwright WebKit with WebGPU.

The pacing check opens a cold Chrome profile for each network speed.
It measures wall time from navigation until the first driving frame and
records Skip availability, every readable title and the visible countdown.
`PROFILES=drop,dip,recover` changes the bandwidth in flight. `PROFILES=blocked`
withholds the lake survey and compares road pixels while the edit waits.
Use `PHONE=1` for the portrait touch profile and `SHOTS=1` to save stills.
The default output folder is `.cache/intro/pace/`.

Run `node tools/check-mobile-startup.mjs` against a production preview
with `URL_BASE` set. Run it separately from other GPU benchmarks. Each case
starts in a new iPhone-sized context with BC textures and GPU timestamps
disabled. The playback cases share a 2.4 MB/s link and add 5 ms of work
per animation callback. Set `ONLY=early,lens` to check the two Skip paths.
`ONLY=full THROTTLE=8` checks a 64 Mbps link and the full set of captions.
The lens check measures 18 seconds of driving, including acceleration.
The full run interrupts the GPU at 99% and 100%. It also reloads the
page at 100% with and without the previous history state. It records
requested WebGPU allocation sizes, frame completion times and screenshots
under `.cache/mobile-startup/`. These checks exercise WebKit on the host
GPU. They cannot reproduce an iPhone's exact memory limit.

Use `--trace` for an uninterrupted pass without mid-film screenshots.
It checks playback duration, each title's readable interval, the five
lens and five key contacts, and the single starter. It logs delayed
display callbacks separately from rendered frames.

The cadence check records a small copy of Chrome's output with captions
and controls hidden. It counts consecutive picture changes in the
middle of each era. Capture adds overhead. Compare runs on the same machine.
`--sound` enables the in-game mix while Chrome mutes the speakers.
By default this check measures the muted opening.
`--local` forces the fallback without transferred canvases. `--quick`
samples the sprites, flat polygons and HD shaders.

Set `URL_BASE` with a trailing slash to test a production preview.
`--watch` measures actual playback, handoff and replay. `--trace`
checks all captions during uninterrupted playback. `--pace` starts at
the first live shot. Both tracing and pacing report the median, 95th
and 99th percentiles and maximum for submission and completion gaps,
CPU time and GPU time. They exclude the held preparation frame and
the final handoff. Use `--silent` to exercise the clock without sound.
`--stress` also tests repeated pullbacks, rotation,
a simulated phone cache failure, an interrupted restore and sound on return.

With Chrome, FFmpeg and the development server, `node tools/intro-reel.mjs`
records 1,368 exposures at 1080p and the same effects mix from an offline
audio context. It retains the DOM captions and focus pulls, hides the
controls and uses the live second lens. It can take longer than playback.
The MP4 has chapter marks for the disk prompt, seven eras, five lens
changes and four cockpit beats. Use `FIRST=40 node tools/intro-reel.mjs --encode`
for a 17-second cut from existing frames. Each encode writes the same
`.cache/intro/film/Endless Road.mp4`, so move it before making another cut.
Use `--resume` after interruption or
`FIRST=48.5 node tools/intro-reel.mjs --pictures` followed by
`node tools/intro-reel.mjs --encode` to replace the last shot.

For a portrait cut, `W` and `H` set the CSS viewport. `DPR` controls
the scale of the recorded frames. Keep the portrait frames separate.
Use `--preroll` to exercise the real-time phone cache.

```sh
OUT=.cache/intro/portrait W=390 H=844 DPR=2 TOUCH=1 QUALITY=low FIRST=40 node tools/intro-reel.mjs --preroll
```

Generate contact sheets after capturing the reel and the [unloaded
shell](coachwork/README.md). The default output directory is the same
as the film. To refresh only the three review sheets in the repository,
run the following from the project root.

```sh
node tools/coachwork/views.mjs
GALLERY=film node tools/intro-gallery.mjs
```

With an existing set of film frames, use
`GALLERY=film node tools/intro-gallery.mjs --opening` to refresh just
the two film sheets without the studio views.
