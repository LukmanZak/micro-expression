# Face Detection

A clean, private, in-browser playground for face, body, hand, and facial-muscle tracking. It is built with React and Google's [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector). Everything runs on your device: no video, photo, or result is ever uploaded.

![Expression menu: live muscle movements on the sample video](docs/demo/expression.gif)

## Contents

- [Demo](#demo)
- [How to use](#how-to-use)
- [Screenshots](#screenshots)
- [Features](#features)
- [Quick start](#quick-start)
- [The three menus](#the-three-menus)
- [How brief-movement detection works](#how-brief-movement-detection-works)
- [Performance](#performance)
- [Limitations and responsible use](#limitations-and-responsible-use)
- [Project structure](#project-structure)
- [Models, assets, and licenses](#models-assets-and-licenses)
- [Regenerating the screenshots and GIFs](#regenerating-the-screenshots-and-gifs)

## Demo

All demos use the bundled sample clip. They were recorded one frame at a time, so the panels show the **inference time per frame** (for example "34 ms"), which is real, but not a live frame rate.

### Face: boxes, confidence, and keypoints

![Face menu demo](docs/demo/face.gif)

### Holistic: face, body, and hands

![Holistic menu demo](docs/demo/holistic.gif)

### Expression: 52 muscle channels, left and right

![Expression menu demo](docs/demo/expression.gif)

### Analyze every frame: log, timeline, and export

The full-frame analysis takes about a minute in real time. This is a time-lapse of it, ending on the finished log, the timeline, and the export buttons.

![Every-frame analysis demo](docs/demo/analysis.gif)

## How to use

### 1. Pick a menu

The three buttons at the top choose what is analyzed: **Face**, **Holistic**, or **Expression**. Switching menus keeps the input tab you selected, but the loaded photo or video is cleared, so load it again.

### 2. Choose an input

| Input | How to start | Details |
| --- | --- | --- |
| **Camera** | Select the **Camera** tab and press **Turn on camera**. Allow camera access when the browser asks. | Detection runs live. Use **Mirror camera** to flip the picture like a mirror. Press **Turn off camera** to stop. The camera needs HTTPS or `localhost`. |
| **Photo** | Select **Photo**, then drop an image on the page or press **Choose a photo**. | Any image your browser can open (JPEG, PNG, WebP, and so on). The photo is analyzed once, and again when you change a setting. Press **Replace photo** or **Remove** to change it. |
| **Video** | Select **Video**, then drop a file on the page, press **Choose a video**, or press **Try the sample video**. | MP4, WebM, or MOV, depending on the codecs your browser supports. Press play on the player and the results follow the video, also when you scrub. Press **Replace video** or **Remove** to change it. |

Nothing you load leaves your device.

### 3. Read the results

- **Face:** the number of faces, then one card per face with its confidence and size in pixels. The picture shows a box and keypoints for each face.
- **Holistic:** how many of the four parts (face, body, left hand, right hand) are currently found, with a point count for each.
- **Expression:** the count of active muscle movements, the five most active muscles with left and right bars, collapsible groups for all 52 channels, and the brief-movement log. The thin line on each bar is the peak of the last second.

The grey pill in the panel shows the processing time per frame, and the frame rate when it can be measured.

### 4. Adjust the settings

The settings are under the results in the side panel.

| Setting | Menu | What it does |
| --- | --- | --- |
| **Confidence threshold** | All | Minimum confidence, from 10% to 95% (default 50%). Raise it for fewer false detections, lower it if faces or body parts drop out. |
| **Face boxes**, **Face keypoints** | Face | Show or hide the box and the keypoints. |
| **Face outline**, **Body skeleton**, **Hands** | Holistic | Show or hide each layer. The numbers in the panel do not change. |
| **Face outline** | Expression | Show or hide the face mesh. |
| **Brief-movement threshold** | Expression | How far a muscle must rise above its resting position to count, from 3 to 25 (default 8). Lower is more sensitive and noisier. |
| **Ignore mouth movements while talking** | Expression | On by default. Drops mouth and jaw movements while the person is talking. |
| **Count blinks and gaze shifts** | Expression | Off by default. Blinks and eye movements are skipped otherwise. |
| **Mirror camera** | Camera only | Flip the live picture. |

### 5. Analyze a whole video (Expression menu)

Live detection can miss very short movements when the computer cannot keep up. For a video file there is a more exact way:

1. Open the **Expression** menu and the **Video** tab, and load a video.
2. Press **Analyze every frame**. A progress bar shows how far it is, and **Cancel** stops it.
3. When it finishes, the log shows every brief movement, the timeline shows when they happened, and the log stays locked to this result.
4. Press **Clear log** to unlock it and return to live detection.

### 6. Export the result

Press **CSV** or **JSON** above the log to save it as a file. The columns and fields are described under [Exporting the log](#exporting-the-log).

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

**Analyze every frame** steps through a video frame by frame, with no skipped frames, and logs every movement that rises and falls in under half a second. Each entry shows the time, the strongest muscle, the side, the other muscles that moved with it, the strength, and the duration.

A timeline above the log shows when each muscle moved, one row per facial area, so you can see the rhythm of a whole clip at a glance. Hover a mark for its details.

On the sample clip, which is mostly a person talking, the log holds 7 entries. Without the speech filter and grouping it held 38, nearly all from the mouth and jaw.

![Brief movement log](docs/screenshots/05-brief-movements.png)

### Responsive layout

The layout collapses to a single column on narrow screens.

<p align="center">
  <img src="docs/screenshots/06-mobile.png" alt="Mobile layout" width="320" />
</p>

## Features

- **Three input sources:** live camera, photo upload, and video upload, each with drag and drop.
- **Three analysis menus:** Face, Holistic, and Expression. Switching menus keeps your input tab.
- **Fully local:** the MediaPipe runtime (WASM), all models, and the font are bundled. Nothing is fetched from a CDN at runtime.
- **GPU first:** each model tries the GPU delegate and falls back to the CPU automatically.
- **Live performance readout:** the panel shows frames per second and the inference time per frame in milliseconds.
- **Brief-movement detector:** a small, unit-tested algorithm that logs short facial muscle movements, plus a full-frame analysis mode for videos.
- **Speech filter:** mouth and jaw movements are ignored while the person is talking, and a "Talking" badge shows when speech is detected.
- **Timeline and export:** a per-area timeline of the log, and one-click **CSV** or **JSON** export for analysis in a spreadsheet or your own code.
- **Grouped log:** muscles that move together appear as one entry, so a single movement is not listed five times.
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
| `npm test` | Run the detector and export tests (28 cases, no browser needed) |
| `npm run lint` | Run Oxlint |
| `npm run screenshots` | Regenerate the images in `docs/screenshots` (see [below](#regenerating-the-screenshots-and-gifs)) |
| `npm run gifs` | Re-record the demo GIFs in `docs/demo`; needs ffmpeg |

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
- A short cooldown stops one muscle from being counted twice.
- Left and right activations are merged into one event, labelled *left*, *right*, or *both sides*.
- When the face disappears the baselines reset, but the log is kept.

### Speech filter

Talking makes the mouth and jaw move constantly, which would drown out everything else. The detector watches the jaw: when it reverses direction (open to close, or close to open) at least 3 times within one second, the person is treated as talking. While that holds, and for 0.4 seconds afterwards, events from the **Mouth** and **Jaw** groups are dropped. Brows, eyes, and cheeks are never filtered.

Speech is only recognised after a few jaw cycles, so when it starts, mouth and jaw events from the previous second are taken back. The filter can be turned off with **Ignore mouth movements while talking**.

This also hides a real smile or lip movement that happens in the middle of speech. That is the cost of the filter.

### Grouping

One real movement usually fires several muscles at once. Events whose time ranges overlap, or fall within 150 ms of each other, are merged into one entry. The entry shows the strongest muscle first, the areas involved, and the other muscles that moved with it. Its time range runs from the earliest start to the latest end, and its strength is that of the strongest member. An event that bridges two earlier entries merges them.

### Exporting the log

The **Export** buttons above the log save everything currently in it. Nothing is uploaded; the file is created in your browser.

- **CSV**: one row per movement, ready for a spreadsheet.

  | Column | Meaning |
  | --- | --- |
  | `id` | Row number, from 1 |
  | `start_s` | Start time in seconds on the video timeline |
  | `duration_ms` | From the earliest start to the latest end of the muscles involved |
  | `peak` | Strongest member, 0 to 100 |
  | `strength` | `slight` (under 20), `moderate` (under 45), or `strong` |
  | `areas` | Facial areas involved, separated by `;` |
  | `lead_muscle`, `side` | The strongest muscle and its side (empty when it has no left/right pair) |
  | `other_muscles` | The remaining muscles in the movement, separated by `;` |

- **JSON**: the same movements with every muscle listed separately (side, peak, start, duration), plus the source file name, the detector settings used, the timeline length, and a note that the values describe muscle movement only.

The file is named after the video, for example `sample-brief-movements.csv`.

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
- **Speech detection is a heuristic.** It looks for a rhythmic jaw, so very quiet or mumbled speech may not be recognised, and a person chewing or yawning repeatedly may be mistaken for talking. Mouth movements are hidden while it is active.
- **Grouping is by timing only.** Two unrelated movements that happen within 150 ms of each other are shown as one entry.
- **Durations are approximate**, to within about one frame.
- **Lighting, camera angle, and head pose matter.** Faces turned away, partly covered, or in dim light give weaker results.
- **Face data is biometric data.** If you process images of other people, make sure you have a lawful basis and their consent, and follow the privacy rules that apply to you.

## Project structure

```text
.
├── docs/
│   ├── demo/                    README GIFs
│   └── screenshots/             README images
├── public/
│   ├── models/                  blaze_face_short_range.tflite, face_landmarker.task, holistic_landmarker.task
│   ├── samples/sample.mp4       Sample clip used by "Try the sample video"
│   └── wasm/                    MediaPipe WASM runtime, copied from @mediapipe/tasks-vision
├── scripts/
│   ├── chrome.mjs               Headless-Chrome driver shared by the two scripts below
│   ├── screenshots.mjs          Screenshot generator
│   └── record-gifs.mjs          Demo GIF recorder
├── tests/                       node:test suites: detector (synthetic signals) and export format
└── src/
    ├── App.tsx                  Top menu, input tabs, result panels, settings
    ├── components/
    │   ├── Stage.tsx            Camera / photo / video input, detection loop, every-frame analysis
    │   ├── ExpressionPanel.tsx  Muscle meters, brief-movement log, export buttons
    │   └── Timeline.tsx         Per-area timeline of the log
    └── lib/
        ├── types.ts             Shared types (Engine, Settings, Summary)
        ├── engines.ts           Registry: face, holistic, expression
        ├── detector.ts          BlazeFace loader
        ├── holistic.ts          Holistic engine and drawing
        ├── expression.ts        Face Landmarker engine, head-motion estimate, glue to the detector
        ├── microMovement.ts     Brief-movement detector, speech filter, grouping (pure, no dependencies)
        ├── exportLog.ts         CSV / JSON export and file download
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

## Regenerating the screenshots and GIFs

Both scripts drive headless Chrome through the DevTools Protocol (`scripts/chrome.mjs`) and need no extra npm packages. Requires Node.js 22 or newer, for the built-in `WebSocket`, and a local Chrome.

### Screenshots

The images in `docs/screenshots` are captured at 2x resolution from the sample clip.

```bash
npm run dev            # terminal 1
npm run screenshots    # terminal 2
```

It captures all six screens and writes them to `docs/screenshots`. The every-frame analysis step takes about a minute. It also checks that the CSV and JSON export produce files, and prints the start of each.

### Demo GIFs

```bash
npm run dev            # terminal 1
npm run gifs           # terminal 2: all four GIFs
npm run gifs -- face   # or only some: face, holistic, expression, analysis
```

This writes `docs/demo/<scene>.gif`. It also needs [ffmpeg](https://ffmpeg.org/) on your PATH (or set `FFMPEG`). Recording the four GIFs takes several minutes.

The video is stepped one frame at a time (seek, wait for the model, capture), so the result does not depend on how fast your computer is. For the same reason, the live frame rate is hidden in the recording and only the inference time is shown. The Expression scene feeds the detector at 30 frames per second between captures, as in real playback.

### Options

| Variable | Default | Purpose |
| --- | --- | --- |
| `CHROME_PATH` | auto-detected | Path to your Chrome executable |
| `APP_URL` | `http://localhost:5173` | Where the app is running |
| `OUT_DIR` | `docs/screenshots` or `docs/demo` | Output folder |
| `FFMPEG` | `ffmpeg` | ffmpeg executable (GIFs only) |

Both scripts render the page at 1x and enlarge the capture, because Chrome 159 headless can fail to decode video when the page is rendered at 2x. If the sample video still fails to load, the scripts retry a few times.
