# Cloudball · Owls 56

Blender 4.3.2 offline pipeline for the original Yang delivery scene. Run commands from this directory in a separate working copy. The input file and motion are not included. Keep the original unchanged. The reduction pass depends on the original part order.

## Inputs

- Place the 480-object source in `source/Owls56.blend`. Its SHA-256 is `d2e5f98684cc7bbca06643393f4407825fedb6299d918690a7aec895403a8046`.
- Save [124_01.bvh](https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/124/124_01.bvh) in the working directory. The loader expects the cgspeed conversion with ZYX rotation channels at 120 Hz.
- For the preview, use Python 3 with NumPy and Pillow, and FFmpeg with libx264 on PATH. Set `FONT_ROOT` to the directory containing `barlow-condensed/BarlowCondensed_700Bold_Italic.ttf`, `dm-mono/DMMono_400Regular.ttf` and `inter/Inter_700Bold.ttf`. These are static Google Fonts faces. The default location is `/usr/share/fonts/truetype/artifacts`.

## Build

Each stage loads the previous file from disk. Use a fresh output directory for a new build. Running the same stage again overwrites its output.

```sh
blender -b -Y source/Owls56.blend --python-exit-code 1 -P reduce.py
blender -b -Y out/Owls56-01-Mesh.blend --python-exit-code 1 -P rig.py
blender -b -Y out/Owls56-02-Rig.blend --python-exit-code 1 -P animate.py
blender -b -Y out/Owls56-03-Pitch.blend --python-exit-code 1 -P export.py
blender -b -Y out/Owls56-03-Pitch.blend --python-exit-code 1 -P verify.py
```

## Resume a preview from the animated blend

```sh
blender -b -Y out/Owls56-03-Pitch.blend --python-exit-code 1 -P render.py
python3 compose.py
```

The render pass caches transparent PNGs and projection metadata in `frames/`. It skips complete pairs. If interrupted during a write, remove the broken pair before resuming. Use a fresh cache when changing pose, light or camera settings. For quick inspection append `-- A427 B446` to the Blender render command and run `python3 compose.py A427 B446`. The final `out/Owls56-Pitch.mp4` has 86 full-speed frames and 174 quarter-speed replay frames at 30 fps. The replay starts at the lift. Studio lighting and overlays are preview-only.

## Game asset

- `out/Owls56-Pitch.glb` contains one skin, 20 joints, 90,067 triangles and one non-looping clip named `Owls56_Pitch_R`. It uses the captured step and follow-through as root motion.
- Playback spans 0 to 2.83333 s. The last grip sample is at 1.925 s (Blender frame 232). The Ball joint then moves independently. The preview flight uses a modeled 34 m/s initial horizontal speed, gravity and spin, and stops at 0.48 s of flight. For live gameplay drive the ball separately after release and suppress the baked ball geometry to avoid duplicates.
- The clip uses CMU samples 215–555, with softened leg lift, foot placement corrections and a glove tuck. The original captured motion does not supply a tracked baseball. Procedural fabric and skin shaders are simplified for glTF. Test performance in the target scene before fielding multiple players.
- The verification script reimports the GLB and compares all joint heads at eight samples, including release and the next frame. The tolerance is 0.1 mm.

## Motion credit

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne (cgspeed). See the [conversion notes and usage terms](https://github.com/una-dinosauria/cmu-mocap/blob/master/READMEFIRST.txt).
