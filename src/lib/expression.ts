import { DrawingUtils, FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from "@mediapipe/tasks-vision";
import { GROUPS } from "./blendshapes";
import { DEFAULT_CONFIG, MicroDetector, type Channel, type Config, type Sample } from "./microMovement";
import type { Analysis, Engine, Mode, Settings } from "./types";

const base = import.meta.env.BASE_URL;
let pending: Promise<FaceLandmarker> | null = null;

function loadLandmarker(): Promise<FaceLandmarker> {
  if (!pending) {
    pending = (async () => {
      const vision = await FilesetResolver.forVisionTasks(`${base}wasm`);
      const make = (delegate: "GPU" | "CPU") =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: false,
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
const PEAK_HOLD_MS = 1200;

let lm: FaceLandmarker;
let lastT = -1;
const peakState: Record<string, { v: number; t: number }> = {};

const CHANNELS: Channel[] = GROUPS.flatMap((g) => g.rows.map((r) => ({ id: r.id, label: r.label, group: g.name, pair: !!r.pair, speech: !!g.speech })));
const detector = new MicroDetector(CHANNELS);
let locked = false;
let lastProcT: number | null = null;
let frameMs: number | null = null;
let spanMs = 0;
let prevNose: { x: number; y: number; t: number } | null = null;

function resetTracking() {
  detector.resetState();
  lastProcT = null;
  frameMs = null;
  prevNose = null;
}


/** Head speed in face-widths per second (a large value means the head is moving). */
function headSpeed(face: { x: number; y: number }[], t: number): number {
  const nose = face[1];
  const a = face[234];
  const b = face[454];
  if (!nose || !a || !b) return 0;
  const width = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  let speed = 0;
  if (prevNose && t > prevNose.t) speed = Math.hypot(nose.x - prevNose.x, nose.y - prevNose.y) / width / ((t - prevNose.t) / 1000);
  prevNose = { x: nose.x, y: nose.y, t };
  return speed;
}

function toSamples(shapes: Record<string, number>): Record<string, Sample> {
  const out: Record<string, Sample> = {};
  for (const ch of CHANNELS) {
    if (ch.pair) {
      const l = shapes[ch.id + "Left"] ?? 0;
      const r = shapes[ch.id + "Right"] ?? 0;
      out[ch.id] = { v: Math.max(l, r), l, r };
    } else out[ch.id] = { v: shapes[ch.id] ?? 0 };
  }
  return out;
}

function track(face: unknown, shapes: Record<string, number>, t: number, s: Settings) {
  if (locked) return;
  if (!face) {
    resetTracking(); // face lost: forget the baseline, keep the log
    return;
  }
  if (lastProcT !== null && t < lastProcT - 300) {
    detector.clear(); // video looped back to the start: new pass
    resetTracking();
    spanMs = 0;
  }
  if (lastProcT !== null && t > lastProcT) {
    const d = t - lastProcT;
    if (d < 2000) frameMs = frameMs === null ? d : frameMs * 0.8 + d * 0.2;
  }
  lastProcT = t;
  spanMs = Math.max(spanMs, t);
  const cfg: Config = { ...DEFAULT_CONFIG, onset: s.onset, blink: s.blink, ignoreSpeech: s.ignoreSpeech };
  detector.update(t, toSamples(shapes), headSpeed(face as { x: number; y: number }[], t), cfg);
}

function render(r: FaceLandmarkerResult, s: Settings, now: number | null, mediaMs: number | null): Analysis {
  const face = r.faceLandmarks[0];
  const shapes: Record<string, number> = {};
  const peaks: Record<string, number> = {};
  for (const c of r.faceBlendshapes[0]?.categories ?? []) {
    if (c.categoryName === "_neutral") continue;
    shapes[c.categoryName] = c.score;
    if (now === null) {
      peaks[c.categoryName] = c.score;
    } else {
      // Hold the peak value briefly so short movements stay visible.
      const p = peakState[c.categoryName];
      if (!p || c.score >= p.v || now - p.t > PEAK_HOLD_MS) peakState[c.categoryName] = { v: c.score, t: now };
      peaks[c.categoryName] = peakState[c.categoryName].v;
    }
  }
  if (mediaMs !== null) track(face, shapes, mediaMs, s);
  return {
    summary: { kind: "expression", present: !!face, shapes, peaks, movements: detector.movements, speaking: detector.speaking, spanMs, frameMs, locked },
    draw(canvas, w, h, mirror) {
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, w, h);
      if (!face || !s.face) return;
      ctx.save();
      if (mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      const du = new DrawingUtils(ctx);
      const k = Math.max(w, h) / 900;
      du.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_TESSELATION, { color: "rgba(255,255,255,.18)", lineWidth: 0.8 * k });
      du.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_CONTOURS, { color: "rgba(255,255,255,.95)", lineWidth: 1.8 * k });
      du.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS, { color: ACCENT, lineWidth: 2 * k });
      du.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS, { color: ACCENT, lineWidth: 2 * k });
      ctx.restore();
    },
  };
}

const opts = (t: number) => ({
  minFaceDetectionConfidence: t,
  minFacePresenceConfidence: t,
  minTrackingConfidence: t,
});

export const expressionEngine: Engine = {
  kind: "expression",
  async load() {
    lm = await loadLandmarker();
  },
  async setMode(mode: Mode, s) {
    await lm.setOptions({ runningMode: mode, ...opts(s.threshold) });
    lastT = s.threshold;
  },
  video(el, ts, s, mediaMs) {
    if (s.threshold !== lastT) {
      lastT = s.threshold;
      void lm.setOptions(opts(s.threshold));
    }
    const t = mediaMs ?? (el.srcObject ? ts : el.currentTime * 1000);
    return render(lm.detectForVideo(el, ts), s, ts, t);
  },
  image(el, s) {
    return render(lm.detect(el), s, null, null);
  },
  reset() {
    detector.clear();
    resetTracking();
    spanMs = 0;
    locked = false;
  },
  lock() {
    locked = true;
  },
};
