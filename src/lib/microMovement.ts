/**
 * Detector for brief facial muscle movements.
 *
 * One "event" = a blendshape channel rises from its baseline, then returns
 * within a short time. Movements that last longer count as ordinary expressions
 * and are ignored (the baseline adapts). This measures muscle movement, not emotion.
 *
 * Two layers sit on top of the raw events:
 *  - Speech filter: while the jaw is clearly opening and closing in a repeating
 *    rhythm, movements of speech-affected areas (mouth, jaw) are dropped.
 *  - Grouping: events from different muscles that overlap in time are merged
 *    into one "movement", because one real movement usually fires several muscles.
 */

export interface Channel {
  id: string;
  label: string;
  group: string;
  /** has a left/right pair (id + "Left" / "Right") */
  pair: boolean;
  /** the area is driven by speech (mouth, jaw), so it can be filtered while talking */
  speech?: boolean;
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

/** One or more overlapping muscle events that belong to the same movement. */
export interface Movement {
  id: number;
  /** start of the earliest member (ms) */
  at: number;
  /** from the earliest start to the latest end (ms) */
  durationMs: number;
  /** strongest member, 0–1 */
  peak: number;
  /** distinct areas involved, strongest first */
  areas: string[];
  /** members sorted by strength, strongest first */
  members: MicroEvent[];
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
  /** drop mouth and jaw movements while the person is talking */
  ignoreSpeech: boolean;
}

export const DEFAULT_CONFIG: Config = {
  onset: 0.08,
  maxMs: 500,
  minFrames: 2,
  headLimit: 0.5,
  blink: false,
  ignoreSpeech: true,
};

const BASELINE_TAU_MS = 800;
const HELD_TAU_MS = 300;
const COOLDOWN_MS = 150;
const MAX_EVENTS = 300;
const MAX_MOVEMENTS = 200;

/** Events whose time ranges are within this gap of each other belong to one movement. */
const GROUP_GAP_MS = 150;

/** Speech = the jaw reverses direction at least this many times within the window. */
const SPEECH_AMP = 0.05;
const SPEECH_WINDOW_MS = 1000;
const SPEECH_MIN_REVERSALS = 3;
/** Keep treating the face as "talking" briefly after the last reversal. */
const SPEECH_HOLD_MS = 400;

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
  /** speech was detected at some point during this event */
  speech: boolean;
}

const isBlinkOrGaze = (id: string) => id === "eyeBlink" || id.startsWith("eyeLook");

function sideOf(pair: boolean, l: number, r: number): Side {
  if (!pair) return "";
  if (l >= r * 1.8 && l - r > 0.03) return "left";
  if (r >= l * 1.8 && r - l > 0.03) return "right";
  return "both sides";
}

/** Detects talking from the rhythm of the jaw opening and closing. */
class SpeechTracker {
  private dir = 0;
  private ext = 0;
  private reversals: number[] = [];
  private until = -1e9;

  reset() {
    this.dir = 0;
    this.ext = 0;
    this.reversals = [];
    this.until = -1e9;
  }

  /** Feed the jaw-open value for this frame. Returns true while talking. */
  update(t: number, jaw: number): boolean {
    if (this.dir === 0) {
      this.dir = 1;
      this.ext = jaw;
    }
    if (this.dir > 0) {
      if (jaw > this.ext) this.ext = jaw;
      else if (this.ext - jaw >= SPEECH_AMP) {
        this.reversals.push(t);
        this.dir = -1;
        this.ext = jaw;
      }
    } else if (jaw < this.ext) {
      this.ext = jaw;
    } else if (jaw - this.ext >= SPEECH_AMP) {
      this.reversals.push(t);
      this.dir = 1;
      this.ext = jaw;
    }
    while (this.reversals.length && t - this.reversals[0] > SPEECH_WINDOW_MS) this.reversals.shift();
    if (this.reversals.length >= SPEECH_MIN_REVERSALS) this.until = t + SPEECH_HOLD_MS;
    return t <= this.until;
  }
}

export class MicroDetector {
  /** every accepted muscle event, oldest first */
  events: MicroEvent[] = [];
  /** events merged by time overlap, oldest first; this is what the log shows */
  movements: Movement[] = [];
  /** true while the person is talking */
  speaking = false;

  private states = new Map<string, State>();
  private speech = new SpeechTracker();
  private lastT: number | null = null;
  private nextId = 1;
  private nextMoveId = 1;
  private channels: Channel[];

  constructor(channels: Channel[]) {
    this.channels = channels;
  }

  /** Remove all events and state. */
  clear() {
    this.events = [];
    this.movements = [];
    this.resetState();
  }

  /** Forget the baselines (for example when the face is lost); events are kept. */
  resetState() {
    this.states.clear();
    this.speech.reset();
    this.speaking = false;
    this.lastT = null;
  }

  /** Process one frame. Returns the new events that finished on this frame. */
  update(t: number, samples: Record<string, Sample>, head: number, cfg: Config): MicroEvent[] {
    const fresh: MicroEvent[] = [];
    const dt = this.lastT === null ? 0 : Math.max(0, t - this.lastT);
    this.lastT = t;

    const jaw = samples.jawOpen?.v;
    const wasSpeaking = this.speaking;
    this.speaking = jaw === undefined ? false : this.speech.update(t, jaw);
    // Talking is only recognised after a few jaw cycles, so the first mouth movements of a
    // sentence were already logged. Take back the speech-area events from the recent past.
    if (cfg.ignoreSpeech && this.speaking && !wasSpeaking) this.retractSpeech(t - SPEECH_WINDOW_MS);

    for (const ch of this.channels) {
      if (!cfg.blink && isBlinkOrGaze(ch.id)) continue;
      const smp = samples[ch.id];
      if (!smp) continue;

      let s = this.states.get(ch.id);
      if (!s) {
        s = { base: smp.v, phase: "idle", startT: 0, above: 0, peak: 0, pl: 0, pr: 0, head: 0, lastEnd: -1e9, speech: false };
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
          s.speech = this.speaking;
        } else {
          s.base += (smp.v - s.base) * (1 - Math.exp(-dt / BASELINE_TAU_MS));
        }
      } else if (s.phase === "active") {
        s.head = Math.max(s.head, head);
        if (this.speaking) s.speech = true;
        if (dev > s.peak) {
          s.peak = dev;
          s.pl = smp.l ?? smp.v;
          s.pr = smp.r ?? smp.v;
        }
        const offset = Math.max(cfg.onset * 0.4, s.peak * 0.35);
        if (dev <= offset) {
          const durationMs = t - s.startT;
          const talkingNoise = cfg.ignoreSpeech && !!ch.speech && s.speech;
          if (s.above >= cfg.minFrames && durationMs <= cfg.maxMs && s.head <= cfg.headLimit && !talkingNoise) {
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
            this.group(ev);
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

  /** Remove speech-area events that started at or after `since`, then rebuild the movements. */
  private retractSpeech(since: number) {
    const speechIds = new Set(this.channels.filter((c) => c.speech).map((c) => c.id));
    const kept = this.events.filter((e) => !(speechIds.has(e.channel) && e.at >= since));
    if (kept.length === this.events.length) return;
    this.events = kept;
    this.movements = [];
    for (const e of kept) this.group(e);
  }

  /** Add an event to the movement it overlaps, or start a new movement. */
  private group(ev: MicroEvent) {
    const start = ev.at;
    const end = ev.at + ev.durationMs;
    const hits = this.movements.filter((m) => start <= m.at + m.durationMs + GROUP_GAP_MS && end >= m.at - GROUP_GAP_MS);

    let target: Movement;
    if (hits.length === 0) {
      target = { id: this.nextMoveId++, at: start, durationMs: ev.durationMs, peak: ev.peak, areas: [ev.group], members: [] };
      this.movements.push(target);
    } else {
      target = hits[0];
      // An event can bridge two earlier movements; merge them into one.
      for (const extra of hits.slice(1)) {
        target.members.push(...extra.members);
        this.movements.splice(this.movements.indexOf(extra), 1);
      }
    }
    target.members.push(ev);

    target.members.sort((a, b) => b.peak - a.peak);
    target.at = Math.min(...target.members.map((m) => m.at));
    target.durationMs = Math.max(...target.members.map((m) => m.at + m.durationMs)) - target.at;
    target.peak = target.members[0].peak;
    target.areas = [...new Set(target.members.map((m) => m.group))];

    this.movements.sort((a, b) => a.at - b.at);
    if (this.movements.length > MAX_MOVEMENTS) this.movements.shift();
  }
}
