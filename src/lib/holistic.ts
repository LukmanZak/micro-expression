import { DrawingUtils, FilesetResolver, HolisticLandmarker, type HolisticLandmarkerResult } from "@mediapipe/tasks-vision";
import type { Analysis, Engine, Mode, Settings } from "./types";

const base = import.meta.env.BASE_URL;
let pending: Promise<HolisticLandmarker> | null = null;

function loadHolistic(): Promise<HolisticLandmarker> {
  if (!pending) {
    pending = (async () => {
      const vision = await FilesetResolver.forVisionTasks(`${base}wasm`);
      const make = (delegate: "GPU" | "CPU") =>
        HolisticLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: `${base}models/holistic_landmarker.task`, delegate },
          runningMode: "VIDEO",
          outputFaceBlendshapes: false,
          outputPoseSegmentationMasks: false,
        });
      try {
        return await make("GPU");
      } catch {
        return await make("CPU");
      }
    })();
    pending.catch(() => (pending = null));
  }
  return pending;
}

const ACCENT = "#2f5bff";
const LEFT = "#ff9f1c";
const RIGHT = "#19c37d";

// Connections between points 0-10 sit on the face; the face mesh already draws them.
const BODY_CONNECTIONS = HolisticLandmarker.POSE_CONNECTIONS.filter((c) => c.start >= 11 && c.end >= 11);

function render(r: HolisticLandmarkerResult, s: Settings): Analysis {
  const face = r.faceLandmarks[0];
  const pose = r.poseLandmarks[0];
  const left = r.leftHandLandmarks[0];
  const right = r.rightHandLandmarks[0];
  return {
    summary: {
      kind: "holistic",
      face: face?.length ?? 0,
      pose: pose?.length ?? 0,
      left: left?.length ?? 0,
      right: right?.length ?? 0,
    },
    draw(canvas, w, h, mirror) {
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      if (mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      const du = new DrawingUtils(ctx);
      const k = Math.max(w, h) / 900;

      if (s.face && face) {
        du.drawConnectors(face, HolisticLandmarker.FACE_LANDMARKS_CONTOURS, { color: "rgba(255,255,255,.9)", lineWidth: 1.6 * k });
        du.drawConnectors(face, HolisticLandmarker.FACE_LANDMARKS_LEFT_IRIS, { color: ACCENT, lineWidth: 1.6 * k });
        du.drawConnectors(face, HolisticLandmarker.FACE_LANDMARKS_RIGHT_IRIS, { color: ACCENT, lineWidth: 1.6 * k });
      }
      if (s.pose && pose) {
        du.drawConnectors(pose, BODY_CONNECTIONS, { color: ACCENT, lineWidth: 4 * k });
        // points 0-10 sit on the face and are covered by the face mesh
        du.drawLandmarks(pose.slice(11), { color: ACCENT, fillColor: "#fff", lineWidth: 2 * k, radius: 4.5 * k });
      }
      if (s.hands) {
        if (left) {
          du.drawConnectors(left, HolisticLandmarker.HAND_CONNECTIONS, { color: LEFT, lineWidth: 3 * k });
          du.drawLandmarks(left, { color: LEFT, fillColor: "#fff", lineWidth: 1.5 * k, radius: 3 * k });
        }
        if (right) {
          du.drawConnectors(right, HolisticLandmarker.HAND_CONNECTIONS, { color: RIGHT, lineWidth: 3 * k });
          du.drawLandmarks(right, { color: RIGHT, fillColor: "#fff", lineWidth: 1.5 * k, radius: 3 * k });
        }
      }
      ctx.restore();
    },
  };
}

let lm: HolisticLandmarker;
let lastT = -1;

const apply = (t: number) =>
  lm.setOptions({
    minFaceDetectionConfidence: t,
    minPoseDetectionConfidence: t,
    minHandLandmarksConfidence: t,
  });

export const holisticEngine: Engine = {
  kind: "holistic",
  async load() {
    lm = await loadHolistic();
  },
  async setMode(mode: Mode, s) {
    await lm.setOptions({
      runningMode: mode,
      minFaceDetectionConfidence: s.threshold,
      minPoseDetectionConfidence: s.threshold,
      minHandLandmarksConfidence: s.threshold,
    });
    lastT = s.threshold;
  },
  video(el, ts, s) {
    if (s.threshold !== lastT) {
      lastT = s.threshold;
      void apply(s.threshold);
    }
    return render(lm.detectForVideo(el, ts), s);
  },
  image(el, s) {
    let out!: Analysis;
    lm.detect(el, (r) => {
      out = render(r, s);
    });
    return out;
  },
};
