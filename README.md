# Tiny guitarist

A 50 second vertical 3D film (1080 x 1920, 30 fps): a tiny long-haired guy jumps, slides and pulls strings on a worn sunburst guitar, timed to your own recording.

The finished film is in `video/strat-3d-reel.mp4`.

## Render it on your own graphics card (Windows)

1. Download this repository (green Code button, Download ZIP) and unpack it, or `git clone` it.
2. Double-click `render.bat`. If Windows shows a warning, choose More info, Run anyway.
3. Keep both windows open. After a few minutes the video is saved as `strat-3d-reel.mp4` next to `render.bat`, and its folder opens.

`render.bat` opens the film in its own Chrome window on the fastest graphics card, so your normal Chrome is not touched. If one way of talking to the card fails, it closes that window and tries the next one (Vulkan, OpenGL, Direct3D).

`render-master.bat` does the same with the least compression (`strat-3d-master.mp4`, about 300 MB), for editing. Quality can also be changed on the page: Fast, High or Highest (used by both starters).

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
