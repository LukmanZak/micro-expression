import { loadDetector } from "./detector";
import { drawDetections } from "./draw";
import { expressionEngine } from "./expression";
import { holisticEngine } from "./holistic";
import type { Engine, Kind, Settings } from "./types";
import type { FaceDetector } from "@mediapipe/tasks-vision";

let det: FaceDetector;
let lastT = -1;

const faceEngine: Engine = {
  kind: "face",
  async load() {
    det = await loadDetector();
  },
  async setMode(mode, s) {
    await det.setOptions({ runningMode: mode, minDetectionConfidence: s.threshold });
    lastT = s.threshold;
  },
  video(el, ts, s: Settings) {
    if (s.threshold !== lastT) {
      lastT = s.threshold;
      void det.setOptions({ minDetectionConfidence: s.threshold });
    }
    const r = det.detectForVideo(el, ts);
    return {
      summary: { kind: "face", faces: r.detections },
      draw: (c, w, h, mirror) => drawDetections(c, w, h, r.detections, { boxes: s.boxes, keypoints: s.keypoints, mirror }),
    };
  },
  image(el, s) {
    const r = det.detect(el);
    return {
      summary: { kind: "face", faces: r.detections },
      draw: (c, w, h) => drawDetections(c, w, h, r.detections, { boxes: s.boxes, keypoints: s.keypoints, mirror: false }),
    };
  },
};

export const engines: Record<Kind, Engine> = { face: faceEngine, holistic: holisticEngine, expression: expressionEngine };
