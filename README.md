# Dani California · John Frusciante

[Explore in 3D](https://atomiquest.github.io/dani/?view=3d) · [Watch the solo](https://atomiquest.github.io/dani/) · [Jump to the tap dance](https://atomiquest.github.io/dani/?t=41.83)

The 51.6-second vertical cut uses 3,096 frames at 60 fps and 1080 × 1920 pixels. The sound is the outro of the supplied dani.mp3, from 3:49.033 to 4:40.633. Playback speed and stereo channels are preserved.

## Interactive player

[Open the stage](https://atomiquest.github.io/dani/?view=3d&tab=0). Press Play to move from the full stage to the tiny guitarist over the first 3.2 seconds. Pausing, seeking and changing playback speed also affect the move. With reduced motion enabled, playback cuts straight to the player.

Drag to orbit or pinch or scroll to zoom. Manual camera controls take over immediately, even while paused. **Close-up** follows the little guy. **Guitar** frames the instrument. **Stage** pulls back to [stay on the wide shot](https://atomiquest.github.io/dani/?view=3d&cam=stage&intro=0&tab=0). Shared links preserve a manually chosen view.

The guitar rests on the padded lid of a 72 cm touring case at center stage. Its cable hangs over the edge and plugs into the amp head on the first tall stack on the right. The guitar has a 64.77 cm scale, the stacks stand 172 cm tall and the kick drum is 60 cm across.

Use the music button to toggle the tab. Share includes the camera angle and optionally the current time. Switch to **Watch video** for the original camera cuts.

The player also accepts arrow keys to rotate, + and − to zoom, R to reset and K to pause. Serve the `docs` folder over HTTP to test it locally. A direct 3D link opens paused so the viewer can start the sound.

The scene in `docs/live` uses the project's Three.js version, optimized models and the v14 sound. The animation uses the audio clock. Run `node tools/bake-pose.cjs` with Node 24+ after choreography changes. Devices without WebGL2 use a lower-resolution WebAssembly renderer. Its build command is in `tools/raster.c`.

## Version 14 · Fixed video

[Download the finished v14 reel](video/Dani-California-Solo-v14.mp4) from the video folder. Open the file and choose **Download raw file**. The video is in Git LFS. If your clone only has a small text pointer, run `git lfs pull` or download the MP4 directly. The older `video/strat-3d-reel.mp4` is the original cut.

The v14 export draws the full guitar in 3D. This removes the moving rectangle behind the character, visible around 12.75 seconds in v13. The reflections are slightly different. The performance, scrolling tab, camera cuts and audio stay in sync with v13.

The Windows project already renders the entire guitar. Its lighting, particles, reflections and blur may differ from the finished MP4. All project assets needed for rendering are in the repository.

## Render on Windows

1. Unzip this folder into a new location. Leave the old project intact.
2. Close old film windows. Double-click render.bat and keep both windows open.
3. The video appears beside render.bat as strat-3d-reel.mp4. For a higher bitrate, use render-master.bat to create strat-3d-master.mp4.

The launcher tries Vulkan, OpenGL and Direct3D in order. It starts a separate local browser window on port 8123. The package includes the models, textures, audio and libraries. It needs no Blender build or original photographs.

## Version 13 · Plaid shirt and 3D concert stage

The supplied MP4 is ready to watch. To make your own render, use the Windows steps above. The audio, notes, shot order and timing match the previous cut.

- film/assets/film/guy.glb now has a red and black plaid shirt over white sleeves, dark denim and black sneakers with white panels, laces and soles. Four color textures changed. The face, hair, mesh, rig, material names and shape keys stay intact.
- film/app/stage.js places the gold curtains, red emblem, platform, deck and shadows in the same 3D space as the guitar. The earlier stage picture remains in the folder for reference.
- film/app/drums.js builds the red kit and cymbal stands. film/app/backline.js builds the amps and microphone. They stay fixed as the camera moves.
- film/app/lights.js adds warm light from the riser and wings and reflected red light from the floor.
- film/app/tab.js keeps the scrolling tab at the top. Only the short section of string at the playing hand or shoe lights up. There is no separate fret label or glow across the neck.
- film/app/guy.js adds four short jumps starting at 10.395, 21.872, 30.089 and 33.287 seconds. He lands on the next attack. Slides and bends keep their timing.
- film/app/tap.js and the landing code in guy.js give every tap its own striking shoe. The right shoe leads. The other shoe lifts or sweeps clear of the string.
- Landings.csv gives the updated first-frame clearances for the 28 tap steps.

### Checks and render notes

The 460 moves cover 51.6 seconds without a gap. All 223 note attacks have a visible string cue, including nine two-string attacks. The 28 taps alternate feet, with 14 strikes on each side. The shoe and string check uses both attack time and the first displayed frame.

The earlier v13 export used a software render of the 3D stage, character, fingerboard and strings. It retained the earlier scrolling tab, portions of the original guitar finish and the existing AAC audio. The project renders the entire scene in Chrome. Lighting, shadows, particles, reflections and motion blur can differ. The Windows GPU launcher has not been tested here.

## Version 12 · Empty concert stage

The guitar now rests on the red floor of the stage in the three supplied references. The shot opens from above. As the camera drops to the neck, it reveals gold curtains, the red emblem, the drums and the amplifier stacks. The only performer is the tiny guitarist.

- The new film/assets/tex/empty-stage.png is a clean plate reconstructed from the supplied screenshots. The background contains no live performers or playback controls.
- film/app/stage.js frames the plate for the existing camera moves and projects the guitar shadow onto the floor. All calculations use the current camera and time.
- README.md records the update. The earlier stage assets are kept for compatibility.

The separate MP4 uses the original version 11 performance, strings and tab. A 3D mask made from the animated meshes and camera at each of the 3,096 frames separates them from the old background. The original AAC stream and its timestamps are unchanged. The stage code was checked for every frame and its shaders compiled under OpenGL ES. The video is ready to watch without another render.

## Version 11 · Fast string changes

At 7.22, 17.05 and 29.32 seconds his right shoe glides along the A string as his left lands on the D string. Both shoes stay down for 22 milliseconds before the right steps across. His hand still plays the start of the note. The original jumps, spins, slides and tap dance remain.

### Files changed in version 11

- film/app/guy.js adjusts when each shoe lands, takes his weight and lifts. The camera, upper body and note timing stay the same.
- README.md records the change and checks.

I checked the shoe surfaces against the moving strings on all 2,537 frames outside planned jumps and sampled the three transitions at 960 Hz. Version 10 had eight frames with both shoes clear of the strings. No unintended lifts remained in those tests. The 28 tap dance strikes match version 10.

The full MP4 combines 33 updated frames of 3D footwork with the version 10 render. The audio is copied unchanged. The separate quarter-speed replay shows all three transitions close up.

## Version 10 · Knees and stance

Watch the split stance at 20.97 seconds (frame 1258, counting from zero). His knees now point over the fronts of his shoes. He rocks his hips back and up so he can keep both feet on the string while reaching across the neck. The change also corrects the left shoe as he turns and lands in the last part of the dance.

### Files changed in version 10

- film/app/guy.js adjusts the shoe angle after planning each footfall. The knees follow the short turn from the hips toward each toe. During a reach, the hips move around the chest within the available leg length. This keeps the shoulders and hands on their original paths.
- README.md describes the change and checks.

I compared the poses at 60 fps across all 3,096 frames. At each foot plant I checked the knee direction against the combined heading of the hip and shoe. In version 9, 495 frames had a knee pointing more than 100 degrees away. Version 10 has none. Some quick reaches still use deep crouches. The camera, all six string movements, finger positions and 28 tap targets match version 9. Version 11 corrects three remaining shoe lifts in this version.

The version 10 MP4 combined the updated 3D legs and hips with the previous render, including 13 freshly rendered frames of the foot close-up. The stereo audio is copied from version 9. Use render.bat only if you want to render the full scene in Chrome.

## Version 9 · Two-handed bends

On each two-handed pull the camera moves closer before he grabs the string. It follows his face as he leans back and lets you see his fingers open again. The camera turns with him on the first release to keep both eyes visible as he turns.

| String | Shot | Frames in the close-up, inclusive | Grip begins | Release |
| --- | --- | ---: | ---: | ---: |
| B | crane | 1843–1883 | 30.807 s | 31.347 s |
| G | finale | 2774–2808 | 46.279 s | 46.780 s |

The hands and face fit below the tab on all 62 frames of the two grips. He starts loosening his right hand one frame before the first release, as in version 8. The other bends are played with his feet. The performance, foot camera, tab notes and audio stay the same.

### Files changed in version 9

- film/app/closeup.js adds two camera paths in the pulls array. They use frame numbers at 60 fps. They run after rehearsal, leaving his gaze, poses and the 13 main shots intact.
- film/app/film.js shortens the shutter for those views to keep the grab and release clear.
- film/app/tab.js softens the fret shading around his fingers during the close-ups.
- README.md lists the new views and timings.

Version 9 introduced 76 newly rendered OpenGL frames with the original version 8 audio. The half-speed replay shows the two bends with a short lead-in and exit. Use the Windows launcher above to render the whole project again in Chrome.

## Version 8 · Foot camera

The close-up runs from 41.83 to 44.60 seconds, starting with the first tap and cutting back as he jumps away. The shoes are about 2.3 times taller on screen than in version 7. The camera looks down across the high strings, follows the moving shoe and eases wider for the final string changes. A short gold trail on the wire shows the direction of each of the 14 slides.

The original 13 shots stay in order. Only two cuts move. The camera plan in timeline.json still directs rehearsal, so the new view cannot turn his body away from the original marks. The final cut frames are in the camera table below. All 28 displayed dance notes were checked against the projected shoes, strings and highlighted fret wires. Both shoes fit inside the picture throughout the shot. His legs briefly cross during the jumps.

### Files changed in version 8

- film/app/closeup.js defines the lens, focus, angle, path and cut frames.
- film/app/director.js applies the two cut changes after rehearsal and path planning.
- film/app/film.js shortens the shutter for the foot camera, keeping the stamps sharp.
- film/app/tab.js shows the slide trail and tones down the fill behind the gold wire during this close-up.
- README.md includes the new timing and these notes.

The choreography, tab notes, models, audio and Landings.csv are unchanged. Version 8 introduced a new OpenGL render of the 166 dance frames. It kept the rest of the version 7 edit and the full audio track.

## Version 7 · Choreography retained in version 8

The player now divides nine more passages between his hands and feet. One shoe braces him while his other foot or hand plays the next note. For nearby string changes he steps across with one foot at a time. This replaces 60 of the 85 small hops in version 6. He still jumps for bigger moves and keeps the original spins and flips.

### Moments to watch

- At 6.38, 16.22 and 28.52 seconds he reaches sideways, then steps onto the new string and skates along it.
- At 11.69 and 33.79 seconds the leading foot supports him while his left hand and right shoe trade notes.
- From 19.38 to 21.85 seconds his right hand starts each short slide on B and his left hand takes it over. His shoes stay on G.
- At 37.08 and 44.71 seconds his feet handle the bends while his hands take the high notes.
- From 41.83 to 44.55 seconds his right shoe leads a 28-note tap dance. He lifts the next shoe, strikes the note, rolls off the toe and shifts his weight. Three strikes are landings from jumps. His arms still windmill as he tries to keep his balance.

Version 7 kept the tab, audio, cut times and note timing from version 6. All 74 slides have the same timing, strings and endpoints as before. This includes the 35 marked in the tab.

### Checking the performance

The supplied screen recording helped identify string positions, slides, double stops and the fast high notes. It is a different performance. The reference video and its soundtrack do not appear in the export.

To check one landing, open Landings.csv. It lists 223 attacks, with a second row for each of the nine double stops. Each row gives the source time, video time, first displayed frame, string, fret and contact. Times are in seconds. Frame numbers start at zero. The clearance column measures the shortest distance between a contact centre and either fret wire on the first displayed frame, in model millimetres.

The last three columns show which limb plays the note, the dance step number where applicable and the result of the contact check. A supporting foot on another string does not count as a strike.

The 3D check compared the shoes and hands to the actual string and fret geometry at the touch key, the audio attack and the first video frame showing each note. All 232 contacts passed. A separate test measured the intended shoe on each of the 28 dance notes, including its lift before the strike. All 622 slide frames were checked for continuous contact. Version 7 kept the 13 camera shots in the same order and at the same times. The animation can be evaluated at any time in any order.

### Where the sources differ

The contact checks tell you whether the character follows this tab. The studio mix alone cannot identify a unique fingering. The screen tab shows eleven bends in the run beginning at 37 seconds. Ten separate rises are distinguishable in the song before it climbs to the high E string. This cut follows those ten. The repeated notes near 42–44 seconds follow the timing in the song. For the overlapping parts around 44.8–46.2 seconds the printed pattern helped place the weaker attacks.

The starts and ends of slides marked with a single slash are estimates. Some G-string rises sound between frets in the mix, so the guide uses the playable target visible in the reference. The last note keeps its pitch dips from the supplied audio. 

## Reading the fret guide

In version 13, follow the glow on the string. The fret number is in the tab above. Two highlighted rows at the same time mean play both strings together. The top line is high E. Slanted strokes before or after a number mean slide into or out of that fret. The tail of light traces the movement along the string. The fixed label stays on the sounding note until the next attack. On a bend, the label shows the fret to hold, and the number after b on the tab is the pitch to reach.

## Files changed in version 7

- film/app/relay.js controls the hand taps, changing stance and transfers from one hand to the other.
- film/app/guy.js solves the arm and leg positions and rolls his weight from one shoe to the other.
- film/app/tap.js times the raised knee, heel drop and 28 alternating shoe strikes.
- film/app/closeup.js frames the reaches and the hands on the middle slides.
- film/app/tab.js follows the playing hand during a slide.
- film/data/timeline.json adds nine reach passages and replaces 51 hops with reaches and nine with steps. The notes keep their original strings and frets. For 19 hand taps the point within the fret moves slightly closer to his fingers.
- Landings.csv records the checks for the new poses.

The models, headstock, three.js and light shaders are unchanged. The AAC file already compensates for encoder delay. Do not trim it again.

## Editing the performance

The notes array uses seconds from the start of this edit. Strings run from 0 for low E through 5 for high e. The f field is the fret. The x coordinate in centimetres is measured from the bridge. Each contact lands inside its fret. Its offset from the wire varies with the reach to the next note. Sounding pitch follows standard tuning. The b field measures a bend in semitones. A curve stores pairs of relative seconds and pitch offset.

In film/data/timeline.json the optional pair field gives the second string at the same fret. When a move uses both strings, s0 and s1 hold the midpoint, such as 0.5 for low E and A. The inFrom and outTo fields give the other ends of marked slides.

Keep moves and notes in sync. The next move must start exactly at the previous end time. Use a single deterministic time value for the tab, character, strings, lights and effects. The shots array stores zero-based rehearsal frame numbers at 60 fps. For the final dance cuts see danceCuts in closeup.js. Keep the existing object and bone names if you edit a model. The Blender scripts are historical references and have not been rerun.

## Camera cues

| Shot | First frame | Seconds |
| --- | ---: | ---: |
| establish | 0 | 0.000 |
| glide | 304 | 5.067 |
| travel | 598 | 9.967 |
| macro | 898 | 14.967 |
| strings | 1040 | 17.333 |
| behind | 1186 | 19.767 |
| high | 1334 | 22.233 |
| crane | 1632 | 27.200 |
| orbit | 1930 | 32.167 |
| hero | 2224 | 37.067 |
| closeB | 2372 | 39.533 |
| closeA | 2510 | 41.833 |
| finale | 2676 | 44.600 |

The bundled three.js and mp4-muxer libraries include their MIT license files in film/lib.
