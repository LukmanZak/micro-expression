/**
 * Detector for brief facial muscle movements.
 *
 * One "event" = a blendshape channel rises from its baseline, then returns
 * within a short time. Movements that last longer count as ordinary expressions
 * and are ignored (the baseline adapts). This measures muscle movement, not emotion.
 */

export interface Channel {
  id: string;
  label: string;
  group: string;
  /** has a left/right pair (id + "Left" / "Right") */
  pair: boolean;
}

export interface Sample {
  v: number;
  l?: number;
  r?: number;
}

export type Side = "" | "left" | "right" | "both sides";

export interface MicroEvent {
  id: number;
  channel: string;
  label: string;
  group: string;
  side: Side;
  /** largest rise above the baseline, 0–1 */
  peak: number;
  durationMs: number;
  /** start time (ms) on the video/camera timeline */
  at: number;
}

export interface Config {
  /** minimum rise above the baseline before it counts (0–1) */
  onset: number;
  /** maximum duration of a brief movement (ms) */
  maxMs: number;
  /** minimum frames above the threshold, filters out 1-frame noise */
  minFrames: number;
  /** maximum head speed (face-widths per second) before it is treated as an artifact */
  headLimit: number;
  /** include blinks and gaze shifts */
  blink: boolean;
}

export const DEFAULT_CONFIG: Config = {
  onset: 0.08,
  maxMs: 500,
  minFrames: 2,
  headLimit: 0.5,
  blink: false,
};

const BASELINE_TAU_MS = 800;
const HELD_TAU_MS = 300;
const COOLDOWN_MS = 150;
const MAX_EVENTS = 300;

type Phase = "idle" | "active" | "held";

interface State {
  base: number;
  phase: Phase;
  startT: number;
  above: number;
  peak: number;
  pl: number;
  pr: number;
  head: number;
  lastEnd: number;
}

const isBlinkOrGaze = (id: string) => id === "eyeBlink" || id.startsWith("eyeLook");

function sideOf(pair: boolean, l: number, r: number): Side {
  if (!pair) return "";
  if (l >= r * 1.8 && l - r > 0.03) return "left";
  if (r >= l * 1.8 && r - l > 0.03) return "right";
  return "both sides";
}

export class MicroDetector {
  events: MicroEvent[] = [];
  private states = new Map<string, State>();
  private lastT: number | null = null;
  private nextId = 1;

  private channels: Channel[];

  constructor(channels: Channel[]) {
    this.channels = channels;
  }

  /** Remove all events and state. */
  clear() {
    this.events = [];
    this.resetState();
  }

  /** Forget the baselines (for example when the face is lost); events are kept. */
  resetState() {
    this.states.clear();
    this.lastT = null;
  }

  /** Process one frame. Returns the new events that finished on this frame. */
  update(t: number, samples: Record<string, Sample>, head: number, cfg: Config): MicroEvent[] {
    const fresh: MicroEvent[] = [];
    const dt = this.lastT === null ? 0 : Math.max(0, t - this.lastT);
    this.lastT = t;

    for (const ch of this.channels) {
      if (!cfg.blink && isBlinkOrGaze(ch.id)) continue;
      const smp = samples[ch.id];
      if (!smp) continue;

      let s = this.states.get(ch.id);
      if (!s) {
        s = { base: smp.v, phase: "idle", startT: 0, above: 0, peak: 0, pl: 0, pr: 0, head: 0, lastEnd: -1e9 };
        this.states.set(ch.id, s);
        continue;
      }

      const dev = smp.v - s.base;

      if (s.phase === "idle") {
        if (dev >= cfg.onset && t - s.lastEnd >= COOLDOWN_MS) {
          s.phase = "active";
          s.startT = t;
          s.above = 1;
          s.peak = dev;
          s.pl = smp.l ?? smp.v;
          s.pr = smp.r ?? smp.v;
          s.head = head;
        } else {
          s.base += (smp.v - s.base) * (1 - Math.exp(-dt / BASELINE_TAU_MS));
        }
      } else if (s.phase === "active") {
        s.head = Math.max(s.head, head);
        if (dev > s.peak) {
          s.peak = dev;
          s.pl = smp.l ?? smp.v;
          s.pr = smp.r ?? smp.v;
        }
        const offset = Math.max(cfg.onset * 0.4, s.peak * 0.35);
        if (dev <= offset) {
          const durationMs = t - s.startT;
          if (s.above >= cfg.minFrames && durationMs <= cfg.maxMs && s.head <= cfg.headLimit) {
            const ev: MicroEvent = {
              id: this.nextId++,
              channel: ch.id,
              label: ch.label,
              group: ch.group,
              side: sideOf(ch.pair, s.pl, s.pr),
              peak: s.peak,
              durationMs,
              at: s.startT,
            };
            fresh.push(ev);
            this.events.push(ev);
            if (this.events.length > MAX_EVENTS) this.events.shift();
          }
          s.phase = "idle";
          s.lastEnd = t;
        } else {
          if (dev >= cfg.onset) s.above++;
          if (t - s.startT > cfg.maxMs) s.phase = "held"; // an ordinary expression, not a brief movement
        }
      } else {
        s.base += (smp.v - s.base) * (1 - Math.exp(-dt / HELD_TAU_MS));
        if (Math.abs(smp.v - s.base) < cfg.onset * 0.5) {
          s.phase = "idle";
          s.lastEnd = t;
        }
      }
    }
    return fresh;
  }
}
