# Tiny guitarist

A 50 second vertical 3D film (1080 x 1920, 30 fps): a tiny long-haired guy jumps, slides and pulls strings on a worn sunburst guitar, timed to your own recording.

## Render it on your own graphics card (Windows)

1. Download or clone this repository.
2. Double-click `render.bat`.
3. Wait until the page says it is finished. The video is saved as `strat-3d-reel.mp4` next to `render.bat`.

`render.bat` opens the film page in its own Chrome window and asks for the fastest graphics card. The page shows which chip it is using. If it still shows the Intel chip, open Windows Settings, System, Display, Graphics, set Chrome to High performance and start `render.bat` again.

Quality can be changed on the page: Fast, High (default) or Highest.

## What is in here

| Folder | Content |
| --- | --- |
| `film/` | the film itself: three.js scene, camera, animation, light, models, sound |
| `film/app/guy.js` | how the little guy moves |
| `film/app/director.js` | the camera and the cuts |
| `film/app/post.js` | depth of field, glow, colour |
| `film/data/timeline.json` | when he jumps, slides and pulls, taken from the timing and loudness of the recording |
| `blender/` | the Python scripts that built the models in Blender 5.3 (for reading; paths inside point to the machine they were made on) |
| `serve.ps1` | the small local web server used by `render.bat`, only reachable from your own computer |

Good to know: he follows the timing of the playing and the position of the hand, not the exact frets. The headstock has its own outline and carries no logo.

three.js and mp4-muxer are used under the MIT licence, see `film/lib`.
