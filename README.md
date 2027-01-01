# Tri Fit

A free tri and bike position check from one side-on trainer video, with on-screen trials of saddle, elbow-pad and crank changes. It is a static web page: the video is read, tracked and
measured in the visitor's browser, and nothing is uploaded. There is no server, account, cookie or analytics.

**A guide, not a diagnosis.**

## Run it

    python3 -m http.server 8000      # then open http://localhost:8000

It must be served; opening `index.html` as a file does not work. Any static host will do.

On an Apple-silicon Mac, `mac/setup.sh` adds the slow accuracy check and the strong outline model for the front view (about 2.5 GB, kept in `~/Library/Application Support/TriFit`)
and `mac/Tri Fit.command` starts the page with it at http://127.0.0.1:8765/. Without it the page works the same, minus that button.

## How it works

1. `app.js` steps through the clip 30 times a second and stores each picture with its real time stamp.
2. RTMPose-m (28 MB) finds the joints in WebAssembly. It homes in on the rider by itself, or from a box drawn by hand.
   After that the page has three steps: check the points, results, try a change.
3. The rider checks four pictures of one stroke and drags any wrong point. A correction applies near that crank position
   and fades towards the next picture, so a hip that is only wrong at the top is only corrected there.
   "Check the knee in nine taps" goes further for the angle that sets saddle height: hip, knee and ankle in three pictures
   at the bottom of the stroke, the automatic points hidden, the three corrections averaged. If the pictures disagree, the ± widens.
   Taps on a bare picture move the point half way and half the gap is added to the ±; taps on stickers count in full.
   Two better sources can replace the automatic points; the page shows them side by side and says which one is in use:
   - **Stickers.** The page explains where they go and how to feel for the bones. After the joints are found the rider taps each
     sticker once; its colour is then followed through every picture, and gaps are filled from the same crank position.
   - **Slow check** (Mac only). Meta's Sapiens2 reads 60 pictures spread over the crank circle. The gap to the automatic points is
     fitted around the circle and applied to the whole clip. The pictures go to a small program on the same Mac, nowhere else.
   Aerobar ranges were set on automatic points, so with another source they move by the gap between the two, except the knee
   at the bottom of the stroke, whose range comes from studies that used stickers.
4. If the rider changes position for two strokes or more (hands lifted, sitting up), the page says when and leaves those
   strokes out. If no position lasts for 60% of the clip, it asks for another piece instead.
5. `core.js` computes seven angles per stroke, an error band and clip-quality checks.
6. "Try a change" moves the saddle (height, fore-aft, tilt), the elbow pads (fore-aft, height, extension tilt) or the crank
   length, and re-solves the limbs with fixed bone lengths. The crank table assumes saddle and pads both move to keep the leg
   extension and back angle.

It recommends a move only if every quality check passes, the rider has looked for a point that is clearly wrong, and the whole error band is
outside the target. Hip, back and shoulder advice needs a target; the page fills in only those with a source.

## Front view: frontal area, drag estimate, cockpit and helmet

`front.html`, `front.js` (page) and `front-core.js` (maths). One front-on clip or photo gives the rider's outline in m², helmet height above
the shoulders, elbow width, hand height, head movement and knee paths, an estimated drag area, and an ordered list of things to test.

1. **Scale.** The rider marks the top and bottom of the front tyre and enters the distance from phone to front axle. Things nearer the camera
   look bigger, so each measure is corrected for how far that body part sits behind the axle (0.47 to 0.8 m, a typical aerobar rider).
   Skipping this matters: moving the reference 0.4 m forward cut measured area by 25% (Olds and Olive 1999).
2. **Outline.** Eight pictures spread over the pedal stroke. In any browser: RTMDet-Ins tiny (24 MB). On a Mac with the helper: Sapiens2 body parts.
   Wrong parts can be rubbed out, missed parts painted in.
3. **Drag area.** (body area + 0.12 m² bicycle) x a drag coefficient of 0.67, range 0.58 to 0.80. Tunnel, one rider in time-trial position:
   0.211 / 0.34 = 0.62 (Defraeye 2010; we read their 0.34 m² as rider plus bicycle, which the paper does not spell out). Road, 19 riders:
   0.349 / (0.338 + 0.12) = 0.76, spread about 12% (Peterman 2015, where area explained only 54% of the differences in drag).
   With one drag area measured on a track, road or in a tunnel, the rider's own coefficient replaces the general one.
4. **Comparing two clips** uses only the part above the front tyre, which is what head, hands, elbows and helmet change. Under 2% of the
   whole area is called "no change". A smaller outline is not proof of less drag: in the 2025 arm study area and drag did not always move together.
5. **Advice** quotes what each study saw, with its source. Most numbers come from one rider or one computer model. The cut-offs for "high head", "wide elbows"
   and "low hands" are our own, no study gives them. No controlled study was found showing that a wide stance is faster.

How well it reads (openly licensed race photos from the internet, not trainer clips):

| Check | Light model | Strong model |
|---|---|---|
| Area above the elbows, 10 photos, against the strong model | +2%, spread 1.1% | - |
| Whole area, same photos | typically 3.5% off, worst 15% (leg behind the wheel) | - |
| Head moved down 2 and 4 cm in 5 photos: error in the change, share of area | up to 1.5% | up to 0.9% |
| Same photo as a shaking 14 s clip: spread between pictures | 0.6% | 0.5% |
| Time for such a clip on an 8 GB Mac | 33 s | 50 s |

The strong model's outlines were checked by eye only. **Not tested:** a real front clip on a trainer, a rider of known area, or any rider with a measured drag area.

## Cleats

`cleats.html`, `cleats.js` (page) and `cleats-core.js` (maths and advice). One photo of each sole, taken from straight above with tape on the two ball
joints. No model is needed.

1. **Six taps per sole:** tip, heel, big toe joint, little toe joint, and the two axle marks on the cleat. The shoe size gives the millimetres (length = EU size x 6.67).
2. **Measures:** where the pedal axle crosses the foot compared with the middle between the two joints, the turn of the cleat against the line from heel to tip
   (the method used on 37 racing cyclists, Ramos-Ortega 2014), its place across the foot, and the left-right difference.
3. **Verdict:** between the two joints is in range, up to 5 mm past one is borderline (the error of finding a joint through a shoe), further is outside. These limits are
   the usual fitting rule plus our own error, not a study result. Turn and side to side get no verdict, because no study gives a best value.
4. **Advice** is mostly "leave it". A cleat is moved back, 5 mm at most at a time, when it sits ahead of the big toe joint, or for foot pain or a sore Achilles tendon. A sore knee
   stops all advice to change something. No wedges. Every step names its studies and says how weak they are.
5. **Side view:** a cleat can't be placed from it. Fitted to two clips of the same shoes, the axle came out 24 mm apart. Its angle "Knee, bottom of stroke" does decide
   whether the saddle should follow the cleat. **Front view:** knee inside or outside the ankle while pushing. Rough, and studies disagree on whether it matters, so it is shown and never decides.

Tested on drawn soles with known values. **Not tested:** photos of real shoes, repeat photos of the same shoe, and the front knee reading on a real clip.

## Looking back at a session
Saving a session keeps its angles with their errors, the targets, the advice, the clip checks and four still pictures, all in the browser (pictures in IndexedDB). The start page shows the last one on one screen: the verdict, which is the worst reading of all angles that have a target, the picture at the bottom of the stroke, and the seven angles. "See full details" opens the ranges, all four pictures, the advice and the checks. A session saved before this existed shows the drawn rider and is judged by today's targets.

## Moving a profile between devices
"Save profile to a file" on the start page writes the saved sessions and settings, never a video, to one JSON file. The four still pictures of the last 10 sessions go along unless you untick them. "Open a saved profile" on another device puts them back and replaces what was there, after asking. Name, bike details and next step can be edited on the start page. So can the avatar: colours for skin, kit, helmet and bike, or a photo, which stays on the device and in the file you save. With saved sessions the start page greets the rider by name, and its drawn rider takes the angles of the chosen session: back, shoulder and elbow exactly, knee and hip within a few degrees. A new clip is compared with the last session on the same kind of bike unless you pick another. A profile file holds personal data: do not commit one.

## Who decides where a joint is?

Nobody can see a joint centre in a side view, so no single source is treated as the truth.

- **People on a picture.** 53 professional fitters measured one video with stickers already on the rider: knee bend ranged from
  36° to 52° (SD 2.9°), and experience made no difference (Journal of Science and Cycling 2025, doi 10.28985/1425.jsc.12).
- **Joint finders.** Three older ones put hip and knee about 30 to 50 mm from lab markers, because of how their training pictures
  were labelled; the ankle was within 1 to 15 mm (PMC8526586). That was walking, running and jumping, not cycling.
- **Fitting practice.** Stickers on the greater trochanter, lateral femoral condyle and lateral malleolus (Retül's points,
  doi 10.28985/1322.jsc.15). Even the trochanter moves against the true hip centre while pedalling (doi 10.1016/0021-9290(94)00080-n).

The joint finder was therefore chosen with checks that need nobody's marks: bones do not change length, and the thigh-to-shank ratio
can be measured with a tape. Seven clips, one rider, tape ratio 1.05:

| Joint finder | Shank length wobble | Thigh | Torso | Thigh to shank |
|---|---|---|---|---|
| RTMPose-s (used before) | 4.1% | 2.2% | 2.3% | 1.02 |
| **RTMPose-m (used now)** | 2.9% | 1.9% | 3.1% | 1.04 |
| RTMPose-x (200 MB, 6 times slower still) | 2.9% | 1.8% | 2.1% | 1.07 |

Meta's Sapiens2 (0.4B, 2026) is steadier still: on 3 clips of 40 pictures the torso wobbled 1.1% (medium: 2.7%) and the arms 0.5%
(medium: 1.1 to 2.0%), with the shank about equal. Its knee bend was within 1.4° of the medium one on all three. It needs about 3 s
per picture on an M1 Mac and has its own licence, so it is an optional extra on the Mac, not part of the public page.

A steady bone can still be steadily misplaced, so this is not proof of accuracy. On 24 hand-marked pictures the medium one was no
closer than the small one. Solving for joint centres from fixed bone lengths alone was tried and rejected: from one flat view the
answer is unstable.

### Following stickers: tested on painted ones only

Coloured dots 5 to 7 px wide were painted into two real clips on all six joints, with motion blur, brightness changes and video
compression, 5 to 23 mm away from the automatic points. After one tap each they were found in 83 to 100% of the pictures, half of
them within 1.4 px.

| Clip | Knee, bottom of stroke: automatic | stickers | painted truth | Largest error, any angle |
|---|---|---|---|---|
| Pink dots, light shorts | 39.5° | 44.7° | 44.7° | 0.9° (elbow) |
| Green dots, dark room | 36.7° | 42.8° | 42.7° | 0.7° (knee, top of stroke) |

This proves the following, not the placing. No clip with real stickers has been tested yet. Half a centimetre of misplacement at the
knee is still about 2°.

### Slow check: is a sample enough?

One clip, 240 pictures all read by Sapiens2: angles from a sample of 24 to 96 pictures were within 1.2° of the angles from all of them
(60 pictures: 0.8° at the knee at the bottom of the stroke).

## How accurate is it?

The figures in this section were measured with the earlier, smaller joint finder unless they say otherwise.


Compared with a larger desktop model (RTMPose-x) on 7 clips: every angle within 3.8°, knee bend at the bottom of the
stroke within 2.4°. **All 7 clips show the same rider**, so the error bands (±4° to ±8°) are provisional until other
riders, body shapes and clothing have been checked. A hand-placed point matters: 1 cm at the knee moves the knee angle by
roughly 4°.

It needs a browser that can decode the clip. iPhone and GoPro HEVC files play in Safari and in Chrome on most recent
devices; otherwise export the clip as H.264.

### Predicted changes against real ones

Compared with joints placed by hand on 24 pictures (6 clips, **2 riders**), before any correction: average error 3.0° at the
knee, 3.3° at the hip, 2.4° at the back, 2.2° at the shoulder, 1.8° at the elbow. At the bottom of the stroke the knee was off
by 3.4° on average and 6.5° at worst. The joint finder places the hip too far forward, which is why the page asks you to check
the hip first and shows wider bands until you do. Starting from the same rider's earlier corrections cut the knee error at the
bottom to about 2.7° and the back error to 1.3°. (That last test averaged two views of each picture.) A joint finder ten times
the size improved the knee by only 0.6°.

Blind test against MyVelofit on 2 clips of one rider, 14 angles, joints marked by hand without seeing either answer: Tri Fit
1.8° average difference from the marks (2.0° with the earlier joint finder), MyVelofit 1.8°, leaving out two pictures taken while
the rider had lifted the hands (3.1° each with them). That is a tie, and the marks are one person's judgement, not the truth. Correcting the knee from one hand-marked picture and checking it on another picture of the same clip
cut the average knee error from 2.8° to 1.9° (4 pictures). The full nine-tap check has not been tested on real marks yet.
Advice on aerobars: five steps in a fixed order (saddle height, fore-aft, pad height, pad reach, crank). The ranges come from 45
results of a commercial service for one rider. On 14 clips measured by both, 58 of 70 answers were the same, 12 differed,
none pointed the opposite way. Saddle fore-aft is only a hint: past the limit
the service moved the saddle back on 3 of 5 clips, and not on the one furthest past it. Saddle height agreed least (8 of 14). The ranges were set on some of the same clips, so
this is not an independent test, and they may not suit other bodies. (Repeated with the current joint finder.) Clips with impossible angles are refused.
Following the advice (28 Dec 2026): 100 simulated riders, one change per film, all ended with no "change" left, after 9 changes on
average and 18 at most, and no adjustment ever reversed direction. It stops once an angle is within the measuring error of its range, not in the middle of it.
It does not look for the fastest position inside a range.
Position changes: the one known change was found (5.4 to 7.5 s), with no false alarm on 4 steady clips, all of one rider.

Seat angle, with the crank axle marked and the picture levelled: within 0.8° of a separate desktop analysis on 4 clips.
Foot angle: within 4° on 3 of those clips and 9.5° off on the fourth, so correct the heel and toe before trusting it.
Millimetres from the crank length alone: about ±6%. The wheelbase is more exact.

Five real before-and-after pairs, one rider, predicted / measured change in degrees:

| Change | Hip, top of stroke | Shoulder | Knee, bottom of stroke |
|---|---|---|---|
| Saddle 10 mm back | -1.3 / +2.4 | +2.2 / -2.3 | -0.3 / -0.6 |
| Saddle 10 mm forward, 7° less nose-down, pads 5 mm up | +1.5 / +1.0 | -1.7 / +6.4 | -7.3 / -8.4 |
| Crank 172.5 to 165, elbows 48 mm back | +2.2 / +0.8 | -10.0 / -7.6 | +3.7 / +11.6 |
| Elbows 48 mm forward | -1.7 / -0.5 | +10.2 / +6.6 | 0 / -1.7 |
| Front end 20 mm up | +2.0 / +0.3 | -0.4 / -0.7 | 0 / +6.8 |

Large moves come out the right way; 10 mm moves drown in clip-to-clip variation; hips open less than predicted. The clips
also differ in cadence, toe angle and camera spot, and the 48 mm figure was itself read from video.

## Test

    pip install playwright && python tests/test_app.py      # uses the installed Chrome
    python tests/test_front.py                              # front view
    python tests/test_profile.py                            # opening and saving a rider's file
    python3 tests/test_server.py                            # the Mac helper, without the model
    python3 tests/test_safari.py                            # the joint finder in this Mac's own Safari engine

## Releasing

Phone app: the page itself, added to the Home Screen (iPhone: Share, Add to Home Screen; Android: the install button). `shared.js` holds
what both pages need for that. Safari hangs with more than one CPU thread, so it gets one: about 0.12 s a picture on an M-series Mac.
Mac app: `mac/build_app.sh` puts "Tri Fit.app" with its own copy of the page into ~/Applications. Run it again after each release.

Raise `V` in `sw.js` with each release. If the model or runtime files change, raise `BIG` too, or returning visitors keep
the old ones. `_headers` is for Cloudflare Pages; on GitHub Pages the service worker sets the same headers.
