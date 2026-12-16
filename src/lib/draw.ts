import type { Detection } from "@mediapipe/tasks-vision";

const ACCENT = "#2f5bff";

export interface DrawOptions {
  boxes: boolean;
  keypoints: boolean;
  mirror: boolean;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function drawDetections(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  detections: Detection[],
  opts: DrawOptions,
) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, width, height);
  const s = Math.max(width, height) / 900; // skala garis & teks mengikuti resolusi

  for (const d of detections) {
    const bb = d.boundingBox;
    if (!bb) continue;
    const x = opts.mirror ? width - bb.originX - bb.width : bb.originX;
    const y = bb.originY;

    if (opts.boxes) {
      ctx.lineWidth = 3 * s;
      ctx.strokeStyle = ACCENT;
      ctx.shadowColor = "rgba(15,23,42,.35)";
      ctx.shadowBlur = 8 * s;
      roundRect(ctx, x, y, bb.width, bb.height, 14 * s);
      ctx.stroke();
      ctx.shadowBlur = 0;

      const score = Math.round((d.categories[0]?.score ?? 0) * 100);
      const label = `${score}%`;
      ctx.font = `600 ${15 * s}px "Geist Variable", system-ui, sans-serif`;
      const tw = ctx.measureText(label).width;
      const padX = 9 * s;
      const ch = 26 * s;
      const cy = Math.max(0, y - ch - 6 * s);
      ctx.fillStyle = ACCENT;
      roundRect(ctx, x, cy, tw + padX * 2, ch, 8 * s);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textBaseline = "middle";
      ctx.fillText(label, x + padX, cy + ch / 2 + 0.5 * s);
    }

    if (opts.keypoints) {
      for (const k of d.keypoints) {
        const kx = (opts.mirror ? 1 - k.x : k.x) * width;
        const ky = k.y * height;
        ctx.beginPath();
        ctx.arc(kx, ky, 5 * s, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.lineWidth = 2.5 * s;
        ctx.strokeStyle = ACCENT;
        ctx.stroke();
      }
    }
  }
}

export function clearCanvas(canvas: HTMLCanvasElement | null) {
  if (!canvas) return;
  canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
}
