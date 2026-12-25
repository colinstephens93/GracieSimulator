# Gracie Simulator

A cosy 3D play pen with Gracie. No goals, no score: just hang out with her.

**[Play it here](https://colinstephens93.github.io/GracieSimulator/)**. On a phone, choose *Add to Home Screen* and it opens full screen, even offline.

## Playing

| Do this | And she… |
| --- | --- |
| Stroke her | leans in, and melts from sitting to lying to a full belly-up roll if you keep going |
| Tap her nose or a paw | gets booped, or gives you her paw |
| Drag, flick or tap **Treat** | takes it from your hand, or chases it. Hold it up high and she sits; hold it low and she lies down |
| **Sit** / **Lie down** | does it. Tap again to let her up |
| **Ball**, or flick the ball | fetches it and brings it back |
| **Come** | trots over and sits in front of you |
| Tap the grass | goes there |
| Drag the lawn / pinch | (looks around / zooms) |

Leave her alone and she sniffs about, drinks from her bowl, gets the zoomies, asks for pets, and naps on her paw-print blanket.

On a computer: drag and scroll with the mouse, or press S, L, T, B, C.

## What is in here

- `blender/gracie.blend`: Gracie herself, with a posable skeleton and real hair that follows it. (Press Z and pick *Rendered* to see her properly.)
- `blender/play_pen.blend`: the fence, sign, trees, dahlias, blanket, bowl, ball and biscuit.
- `blender/*.py`: the scripts that sculpt all of it. `gracie_shape.py` holds her proportions and coat colours.
- `game/`: the game's source code.

## Changing things

Pushing to `main` rebuilds the game and puts it live. To try changes first you need Node.js:

```
cd game
npm ci             # once
npm run dev        # live version at http://localhost:5178
npm run build      # finished game in dist/
```

The build makes `dist/app/`, which is what goes live, and `dist/gracie-simulator.html`, the whole game in one file that plays offline with a double-click.

To change the 3D models, edit the scripts and run `sh build.sh`, which needs Blender 5.2, then commit the updated `.pack` files. Editing the `.blend` files by hand does not change the game; the scripts are the source.

Uses [three.js](https://threejs.org) (MIT) and the Grandstander typeface (SIL Open Font License).
