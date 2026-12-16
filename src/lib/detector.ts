import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";

const base = import.meta.env.BASE_URL;
let pending: Promise<FaceDetector> | null = null;

export type Mode = "IMAGE" | "VIDEO";

/** Memuat model sekali saja. Semua file (wasm + model) disajikan lokal. */
export function loadDetector(): Promise<FaceDetector> {
  if (!pending) {
    pending = (async () => {
      const vision = await FilesetResolver.forVisionTasks(`${base}wasm`);
      const make = (delegate: "GPU" | "CPU") =>
        FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `${base}models/blaze_face_short_range.tflite`,
            delegate,
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5,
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
