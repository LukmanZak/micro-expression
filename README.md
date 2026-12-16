# Face Detection

A clean, private, in-browser playground for face, body, hand, and facial-muscle tracking. It is built with React and Google's [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector). Everything runs on your device: no video, photo, or result is ever uploaded.

![Face detection on the sample video](docs/screenshots/02-face-detection.png)

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Quick start](#quick-start)
- [The three menus](#the-three-menus)
- [How brief-movement detection works](#how-brief-movement-detection-works)
- [Performance](#performance)
- [Limitations and responsible use](#limitations-and-responsible-use)
- [Project structure](#project-structure)
- [Models, assets, and licenses](#models-assets-and-licenses)
- [Regenerating the screenshots](#regenerating-the-screenshots)

## Screenshots

All screenshots use the bundled sample clip (`public/samples/sample.mp4`).

### Start screen

Pick a menu at the top and an input source below it: **Camera**, **Photo**, or **Video**. Drag and drop works for photos and videos.

![Start screen](docs/screenshots/01-start.png)

### Face: boxes, confidence, and keypoints

BlazeFace finds every face in the frame and reports a confidence score, a bounding box, and six keypoints (eyes, nose, mouth, and both ears). The confidence slider filters weak detections.

![Face detection](docs/screenshots/02-face-detection.png)

### Holistic: face, body, and both hands

One model tracks 478 face points, 33 body points, and 21 points per hand. The panel shows which parts are currently visible, and each part can be switched on or off.

![Holistic tracking](docs/screenshots/03-holistic.png)

### Expression: 52 facial muscle movements

Face Landmarker reports 52 blendshape values (0 to 100) grouped by area: brows, eyes, cheeks and nose, mouth, and jaw. Paired muscles show separate left and right bars, and the thin marker on each bar holds the peak of the last second so very short movements stay visible.

![Expression panel](docs/screenshots/04-expression.png)

### Brief movements: log from a full-frame analysis

**Analyze every frame** steps through a video frame by frame, with no skipped frames, and logs every movement that rises and falls in under half a second. Each entry shows the time, the muscle, the side, the strength, and the duration.

![Brief movement log](docs/screenshots/05-brief-movements.png)

### Responsive layout

The layout collapses to a single column on narrow screens.

<p align="center">
  <img src="docs/screenshots/06-mobile.png" alt="Mobile layout" width="320" />
</p>

## Features

- **Three input sources:** live camera, photo upload, and video upload, each with drag and drop.
- **Three analysis menus:** Face, Holistic, and Expression. Switching menus keeps your input source.
- **Fully local:** the MediaPipe runtime (WASM), all models, and the font are bundled. Nothing is fetched from a CDN at runtime.
- **GPU first:** each model tries the GPU delegate and falls back to the CPU automatically.
- **Live performance readout:** the panel shows frames per second and the inference time per frame in milliseconds.
- **Brief-movement detector:** a small, unit-tested algorithm that logs short facial muscle movements, plus a full-frame analysis mode for videos.
- **Tunable:** confidence threshold, brief-movement threshold, per-layer toggles, camera mirroring, and an option to count blinks and gaze shifts.
- **Accessible basics:** keyboard focus rings, labelled controls, ARIA roles for tabs, switches, and meters, and reduced-motion support.

## Quick start

Requirements: Node.js 22 or newer and a current version of Chrome, Edge, or Firefox. WebGL 2 is recommended for the GPU delegate.

```bash
npm install
npm run dev
```

Then open http://localhost:5173 and choose **Turn on camera**, or open the **Video** tab and choose **Try the sample video**.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload |
| `npm run build` | Type-check and create a production build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run Oxlint |
| `npm run screenshots` | Regenerate the images in `docs/screenshots` (see [below](#regenerating-the-screenshots)) |

The camera needs a secure context. `localhost` works as is; when you deploy, serve the app over HTTPS.

## The three menus

| Menu | Model | Output | Best for |
| --- | --- | --- | --- |
| **Face** | BlazeFace short-range | Face count, a box, a confidence score, and 6 keypoints per face | Finding one or several faces at selfie distance |
| **Holistic** | Holistic Landmarker | 478 face + 33 body + 2 × 21 hand points for one person | Gesture and posture demos, upper-body framing |
| **Expression** | Face Landmarker | 52 blendshapes plus a brief-movement log for one face | Studying facial muscle movement |

Notes:

- Face detection works best within about 2 meters of the camera. Small or distant faces can be missed.
- Holistic and Expression track **one** person: the one who is most clearly visible.
- Left and right labels follow the naming used by MediaPipe's blendshapes. Verify the side with a quick one-sided movement before relying on it.

## How brief-movement detection works

The detector lives in [`src/lib/microMovement.ts`](src/lib/microMovement.ts) and has no UI or MediaPipe dependency, so it is easy to test on its own.

For each muscle channel it keeps a slowly adapting **baseline** (its resting value). An event is logged when the channel:

1. rises at least **onset** above its baseline (default 8 on the 0 to 100 scale, adjustable with the slider),
2. stays above that level for at least **2 frames**, which filters one-frame noise, and
3. falls back to near the baseline in **500 ms or less**.

Anything that lasts longer is treated as an ordinary expression: it is ignored and the baseline adapts to it. A few extra rules keep the log honest:

- A movement during fast head motion (more than 0.5 face-widths per second) is discarded as an artifact.
- Blinks and gaze shifts are skipped unless you turn on **Count blinks and gaze shifts**.
- A short cooldown stops one movement from being counted twice.
- Left and right activations are merged into one event, labelled *left*, *right*, or *both sides*.
- When the face disappears the baselines reset, but the log is kept.

### Live vs. every-frame analysis

Live detection only sees the frames your browser manages to process. If processing drops below about 14 frames per second, the panel warns you that movements shorter than 200 ms can be missed.

For videos, **Analyze every frame** removes that limit. It seeks through the clip, skips duplicate frames by comparing a small pixel fingerprint, and runs the detector on each distinct frame. It depends only on the video's own timeline, so the result does not depend on how fast your computer is, and it still works when the tab is in the background. The log is then locked to that analysis until you press **Clear log**.

## Performance

Speed depends on your hardware, the video resolution, and whether the GPU delegate is available. The panel always shows the measured values for your machine.

As a rough guide, on a laptop with integrated graphics in Chrome, one frame takes about:

| Menu | Time per frame |
| --- | --- |
| Face | about 10 to 40 ms |
| Expression | about 25 to 30 ms |
| Holistic | about 80 to 200 ms |

Holistic runs several models at once, so it is the heaviest by a wide margin. If it feels slow, lower the input resolution or switch to Face or Expression.

## Limitations and responsible use

- **This measures muscle movement, not emotion.** A value such as "brow lower: 64" says how far a muscle moved. It does not say what a person feels, and it must not be used to judge honesty, personality, or intent. That kind of inference is not scientifically reliable, can be biased, and is restricted or banned in some places, especially in workplaces.
- **It is not a micro-expression classifier.** Real micro-expressions are very brief and subtle, and are usually studied with high-speed cameras and specialized models. This app logs short, small muscle movements as a starting point. A normal webcam at 30 fps is at the edge of what is feasible.
- **Speech creates many brief mouth and jaw movements.** On a talking subject the log will contain a lot of them. A single real movement can also trigger several muscle channels at once.
- **Durations are approximate**, to within about one frame.
- **Lighting, camera angle, and head pose matter.** Faces turned away, partly covered, or in dim light give weaker results.
- **Face data is biometric data.** If you process images of other people, make sure you have a lawful basis and their consent, and follow the privacy rules that apply to you.

## Project structure

```text
.
├── docs/screenshots/            README images
├── public/
│   ├── models/                  blaze_face_short_range.tflite, face_landmarker.task, holistic_landmarker.task
│   ├── samples/sample.mp4       Sample clip used by "Try the sample video"
│   └── wasm/                    MediaPipe WASM runtime, copied from @mediapipe/tasks-vision
├── scripts/screenshots.mjs      Headless-Chrome screenshot generator
└── src/
    ├── App.tsx                  Top menu, input tabs, result panels, settings
    ├── components/
    │   ├── Stage.tsx            Camera / photo / video input, detection loop, every-frame analysis
    │   └── ExpressionPanel.tsx  Muscle meters and the brief-movement log
    └── lib/
        ├── types.ts             Shared types (Engine, Settings, Summary)
        ├── engines.ts           Registry: face, holistic, expression
        ├── detector.ts          BlazeFace loader
        ├── holistic.ts          Holistic engine and drawing
        ├── expression.ts        Face Landmarker engine, head-motion estimate, glue to the detector
        ├── microMovement.ts     Brief-movement detector (pure, no dependencies)
        ├── blendshapes.ts       The 52 channels, grouped and labelled
        └── draw.ts              Face box and keypoint drawing
```

Each menu is an `Engine` (`load`, `setMode`, `video`, `image`). `Stage` is engine-agnostic, so adding a new MediaPipe task means writing one engine and one result panel.

## Models, assets, and licenses

The models are not trained or modified here. They are downloaded once and served from `public/models`:

| File | Source |
| --- | --- |
| `blaze_face_short_range.tflite` | [BlazeFace short-range](https://huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range) |
| `face_landmarker.task` | `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task` |
| `holistic_landmarker.task` | `https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task` |

The WASM runtime in `public/wasm` comes from the `@mediapipe/tasks-vision` package. After upgrading that package, refresh it:

```bash
cp node_modules/@mediapipe/tasks-vision/wasm/* public/wasm/
```

On Windows PowerShell:

```powershell
Copy-Item node_modules\@mediapipe\tasks-vision\wasm\* public\wasm\
```

The MediaPipe libraries are released under the Apache 2.0 license. Check each model's model card for its own terms before you redistribute it. This repository does not declare a license of its own yet. The font is [Geist](https://fontsource.org/fonts/geist) through `@fontsource-variable/geist`.

Replace `public/samples/sample.mp4` with your own clip if you like. Make sure you have the right to use and share any video you include.

## Regenerating the screenshots

The images in `docs/screenshots` are produced by a small script that drives headless Chrome through the DevTools Protocol. It needs no extra packages.

```bash
npm run dev            # terminal 1
npm run screenshots    # terminal 2
```

It captures all six screens at 2x resolution and writes them to `docs/screenshots`. The every-frame analysis step takes about 40 seconds. Options:

| Variable | Default | Purpose |
| --- | --- | --- |
| `CHROME_PATH` | auto-detected | Path to your Chrome executable |
| `APP_URL` | `http://localhost:5173` | Where the app is running |
| `OUT_DIR` | `docs/screenshots` | Output folder |

Requires Node.js 22 or newer, for the built-in `WebSocket`.
