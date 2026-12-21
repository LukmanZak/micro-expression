import type { Detection } from "@mediapipe/tasks-vision";
import type { MicroEvent, Movement } from "./microMovement";

export type { MicroEvent, Movement };

export type Kind = "face" | "holistic" | "expression";
export type Mode = "IMAGE" | "VIDEO";

export interface Settings {
  threshold: number;
  mirror: boolean;
  /** Face menu */
  boxes: boolean;
  keypoints: boolean;
  /** Menu Holistic */
  face: boolean;
  pose: boolean;
  hands: boolean;
  /** Expression menu: minimum rise for a brief movement to count (0–1) */
  onset: number;
  /** Expression menu: include blinks and gaze shifts */
  blink: boolean;
  /** Expression menu: drop mouth and jaw movements while the person is talking */
  ignoreSpeech: boolean;
}

export type Summary =
  | { kind: "face"; faces: Detection[] }
  | { kind: "holistic"; face: number; pose: number; left: number; right: number }
  | {
      kind: "expression";
      present: boolean;
      shapes: Record<string, number>;
      peaks: Record<string, number>;
      /** brief movements, with overlapping muscles merged */
      movements: Movement[];
      /** the person is talking (jaw opening and closing in a rhythm) */
      speaking: boolean;
      /** furthest point reached on the timeline (ms) */
      spanMs: number;
      /** average gap between processed frames (ms) */
      frameMs: number | null;
      /** log is locked by the every-frame analysis */
      locked: boolean;
    };

export interface Analysis {
  summary: Summary;
  draw(canvas: HTMLCanvasElement, width: number, height: number, mirror: boolean): void;
}

export interface Engine {
  kind: Kind;
  load(): Promise<void>;
  setMode(mode: Mode, s: Settings): Promise<void>;
  /** mediaMs: actual video time (ms), used when frames are not played in real time */
  video(el: HTMLVideoElement, timestamp: number, s: Settings, mediaMs?: number): Analysis;
  image(el: HTMLImageElement, s: Settings): Analysis;
  /** Clear the log and unlock it (optional). */
  reset?(): void;
  /** Lock the log so playback does not overwrite analysis results (optional). */
  lock?(): void;
}

export const emptySummary = (kind: Kind): Summary =>
  kind === "face"
    ? { kind, faces: [] }
    : kind === "holistic"
      ? { kind, face: 0, pose: 0, left: 0, right: 0 }
      : { kind, present: false, shapes: {}, peaks: {}, movements: [], speaking: false, spanMs: 0, frameMs: null, locked: false };
