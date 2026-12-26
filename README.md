# Galerna

**Sculpt coastlines in real time, in your browser.** Cliffs, caves, islands and mountains with sea, clouds, storms and vegetation, at over 100 FPS in 1440p on an RTX 4060. Built with Three.js and WebGPU.

**▶ Try it:** https://dacerrat.github.io/galerna/

![Playa del Silencio — Galerna WebGPU](docs/media/hero.jpg)

> You need a browser with WebGPU: a recent Chrome or Edge (or Firefox/Safari with WebGPU enabled), with hardware acceleration on.

[![Drone flight over the Asturian Coast: weather, times of day and terrain made live](docs/media/vuelo.webp)](https://dacerrat.github.io/galerna/media/vuelo.mp4)

**🎬 [Watch the video with sound](https://dacerrat.github.io/galerna/media/vuelo.mp4)** (41 s) · [Download it in 4K at 60 FPS](https://github.com/Dacerrat/galerna/releases/tag/video-costa-asturiana). Everything you see comes from the editor itself. Relief: MDT, PNOA-LiDAR © Instituto Geográfico Nacional de España (CC BY 4.0 [scne.es](https://www.scne.es)).

![Sculpting sea stacks, arches and cliffs in real time at Playa del Silencio](docs/media/demo.webp)

| | |
|---|---|
| ![Wild Island: the cove](docs/media/cala.jpg) | ![The arch of Wild Island at sunset](docs/media/arco.jpg) |
| ![Atlantic storm with lightning over Playa del Silencio](docs/media/storm.jpg) | ![Aerial view of the real relief, from IGN data](docs/media/aerial.jpg) |
| ![A gale seen from the sea, facing the cliffs](docs/media/sea_gale.jpg) | ![Morning sea fog at the headland](docs/media/fog.jpg) |

## About me

I'm **Daniel Cerrato**, a multiplatform developer. I build apps and take them all the way to Google Play: mine is [MemeCoop](https://memecoop.app), a meme game for groups of friends. I have also been modelling and animating in Blender since 2020, and Galerna is what comes out of putting the two together, code and 3D.

**👉 My portfolio: [dacerrat.github.io](https://dacerrat.github.io/)**, with my projects, my background and how to reach me.

## Performance

The idea is for it to look like a render and move like a game.

| RTX 4060, 2560 × 1440 | |
|---|---|
| **Frame rate** | **105–115 FPS** with automatic resolution |
| **GPU time per frame** | about 5 ms at 1080p with every pixel drawn |
| **First load** | about 6 s, with the world already built |

How it gets there:

- **Terrain in parallel**: it is meshed on up to 8 threads, and sculpting only rebuilds the pieces you touch.
- **Fewer pixels, same detail**: it draws around 67% of the pixels and temporal antialiasing rebuilds the rest. The resolution adjusts itself, aiming for 120 FPS.
- **No wasted work**: the sea is only drawn where it can be seen, the GPU itself picks which grass to draw, and meshes get lighter with distance.
- **Overlapped loading**: downloads, terrain and shaders all move forward at once.
- **A light version for phones**, which turns itself on.

All of it is measured: `scripts/gpu-bench.mjs` tells you how many milliseconds each part of the scene costs.

## What you can do

- **Sculpt** in true 3D: raise, dig, smooth, flatten and open caves, with undo and redo.
- **Create landforms** in one stroke: mountain ranges, headlands, coves, islands and valleys, worn down by an erosion engine.
- **Place** arches, sea stacks and grottoes, and **paint** meadow, flowers, heather or ferns.
- **Change the weather and the hour**: from a clear day to a thunderstorm, and from a calm sea to a gale.
- **Explore two maps**: the Asturian Coast, which is Playa del Silencio with its real relief, and Wild Island, an invented one.
- **Save** the scene, or export it to `.glb`.

## Under the hood

- **Volumetric terrain** (SDF) with Dual Contouring, 768 × 768 m you can edit and coast all the way to the horizon.
- **Spectral ocean** (FFT on the GPU) with breakers, foam, refraction and reflections.
- **Physically based sky**, volumetric clouds and fog, and rain that wets the ground and leaves puddles.
- **Atlantic vegetation** that spreads according to the relief and moves with the gusts of wind.
- **Sound from real recordings**, placed in 3D.

## Controls

| Action | Control |
|---|---|
| Move and look | **WASD** + **Q/E**, and drag with the **right button** |
| Use the tool | **Left click** (**Shift** inverts it) |
| Pick a tool and its size | **1–9**, and **`[`** **`]`** |
| Undo and redo | **Ctrl+Z** and **Ctrl+Y** |
| Cinema mode, pause and mute | **H**, **P** and **M** |

On a phone: one finger looks or sculpts, two fingers move the camera, and the stick on the left flies.

The app is in English and Spanish: switch with **EN / ES** at the top right.

<details>
<summary>URL parameters</summary>

- `?map=playa-silencio` or `?map=isla-brava` opens a map (the Asturian Coast or Wild Island).
- `?view=` goes to a spot: `playa`, `peninsula`, `acantilados` or `praderas` on the Asturian Coast; `cala`, `pedrero`, `arco`, `agujas`, `barra`, `ria` or `pico` on Wild Island.
- `?hora=` sets the hour (`0–24`), `?weather=` the weather (`clear`, `fair`, `overcast`, `fog`, `gale`, `storm`) and `?storm=` the thunderstorm (`0–1`).
- `?quality=light|full` picks the light or the full version.
- `?cam=x,y,z,tx,ty,tz` places the camera. `?fft=0`, `?spray=0` and `?postfx=0` turn off waves, spray and post-processing.

</details>

## Development

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # checks the types and builds into dist/
```

Every push to `main` publishes the site. The code is in `src/`, arranged by topic (`sdf`, `sculpt`, `scene`, `render`, `atmosphere`, `vegetation`, `audio`…), and `scripts/` holds the tools to measure, capture and build maps.

## Credits

- **Relief of the Asturian Coast**: Modelo Digital del Terreno, PNOA-LiDAR © Instituto Geográfico Nacional de España, CC BY 4.0 ([scne.es](https://www.scne.es)).
- **Sounds**: 72 CC0 recordings from Freesound, taken from [FSD50K](https://zenodo.org/records/4060432). [List of authors](public/sounds/CREDITS.md).
