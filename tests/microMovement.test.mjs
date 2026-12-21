import test from "node:test";
import assert from "node:assert/strict";
import { MicroDetector, DEFAULT_CONFIG } from "../src/lib/microMovement.ts";

const CHANNELS = [
  { id: "browInnerUp", label: "Inner brow raise", group: "Brows", pair: false },
  { id: "eyeSquint", label: "Eye squint", group: "Eyes", pair: true },
  { id: "eyeBlink", label: "Blink", group: "Eyes", pair: true },
  { id: "mouthSmile", label: "Smile", group: "Mouth", pair: true, speech: true },
  { id: "jawOpen", label: "Jaw open", group: "Jaw", pair: false, speech: true },
];

const FPS = 30;
const DT = 1000 / FPS;

// Deterministic noise so the tests never flake.
function makeNoise(seed = 1) {
  let r = seed;
  return (amp) => {
    r = (r * 16807) % 2147483647;
    return (r / 2147483647 - 0.5) * 2 * amp;
  };
}

/** A smooth pulse that starts at t0, lasts dur ms and peaks at amp. */
const pulse = (t, t0, dur, amp) => (t >= t0 && t < t0 + dur ? amp * Math.sin((Math.PI * (t - t0)) / dur) : 0);

/**
 * Runs a synthetic signal through the detector.
 * sig(t) returns { brow, squint, squintL, squintR, blink, smileL, smileR, jaw } (all optional, 0-1).
 */
function run(sig, { seconds = 6, head = () => 0, cfg = {}, noise = 0.015 } = {}) {
  const d = new MicroDetector(CHANNELS);
  const c = { ...DEFAULT_CONFIG, ...cfg };
  const n = makeNoise();
  for (let t = 0; t <= seconds * 1000; t += DT) {
    const s = sig(t);
    const pairOf = (both, l, r) => {
      const left = both ?? l ?? 0;
      const right = both ?? r ?? 0;
      return { v: Math.max(left, right), l: left, r: right };
    };
    d.update(
      t,
      {
        browInnerUp: { v: Math.max(0, 0.1 + (s.brow ?? 0) + n(noise)) },
        eyeSquint: pairOf(s.squint, s.squintL, s.squintR),
        eyeBlink: pairOf(s.blink, s.blinkL, s.blinkR),
        mouthSmile: pairOf(undefined, s.smileL, s.smileR),
        jawOpen: { v: Math.max(0, (s.jaw ?? 0) + n(noise)) },
      },
      head(t),
      c,
    );
  }
  return d;
}

/** Talking: the jaw opens and closes at `hz` for the given time range. */
const talking = (t, from, to, hz = 4, amp = 0.2) =>
  t >= from && t < to ? amp * (0.5 + 0.5 * Math.sin(2 * Math.PI * hz * ((t - from) / 1000) - Math.PI / 2)) : 0;

/* ---------- Brief-movement detection ---------- */

test("a 250 ms brow raise is logged once", () => {
  const d = run((t) => ({ brow: pulse(t, 2000, 250, 0.25) }));
  assert.equal(d.events.length, 1);
  assert.equal(d.events[0].channel, "browInnerUp");
});

test("a sustained 1.8 s expression is not a brief movement", () => {
  const d = run((t) => ({ brow: t > 2000 && t < 3800 ? 0.4 : 0 }));
  assert.equal(d.events.length, 0);
});

test("noise alone logs nothing over 20 seconds", () => {
  assert.equal(run(() => ({}), { seconds: 20 }).events.length, 0);
});

test("a slow drift logs nothing", () => {
  assert.equal(run((t) => ({ brow: (t / 6000) * 0.3 })).events.length, 0);
});

test("a single-frame spike is treated as noise", () => {
  assert.equal(run((t) => ({ brow: Math.abs(t - 2000) < DT / 2 ? 0.3 : 0 })).events.length, 0);
});

test("blinks are ignored by default and counted when enabled", () => {
  const sig = (t) => ({ blink: pulse(t, 2000, 200, 0.9) });
  assert.equal(run(sig).events.length, 0);
  assert.equal(run(sig, { cfg: { blink: true } }).events.length, 1);
});

test("a one-sided movement is labelled left or right", () => {
  const left = run((t) => ({ squintL: pulse(t, 2000, 300, 0.3), squintR: 0.02 }));
  assert.equal(left.events[0].side, "left");
  const right = run((t) => ({ squintR: pulse(t, 2000, 300, 0.3), squintL: 0.02 }));
  assert.equal(right.events[0].side, "right");
});

test("a two-sided movement is labelled both sides", () => {
  const d = run((t) => ({ squint: pulse(t, 2000, 300, 0.3) }));
  assert.equal(d.events[0].side, "both sides");
});

test("movement during fast head motion is discarded", () => {
  const d = run((t) => ({ brow: pulse(t, 2000, 250, 0.25) }), { head: (t) => (t > 1900 && t < 2300 ? 1.2 : 0.05) });
  assert.equal(d.events.length, 0);
});

test("the onset threshold controls sensitivity", () => {
  const sig = (t) => ({ brow: pulse(t, 2000, 250, 0.05) });
  assert.equal(run(sig).events.length, 0);
  assert.equal(run((t) => ({ brow: pulse(t, 2000, 250, 0.1) }), { cfg: { onset: 0.04 } }).events.length, 1);
});

test("movements that happen at low frame rate are not reliable", () => {
  const d = new MicroDetector(CHANNELS);
  for (let t = 0; t <= 6000; t += 125) {
    d.update(t, { browInnerUp: { v: 0.1 + pulse(t, 2000, 160, 0.3) } }, 0, DEFAULT_CONFIG);
  }
  assert.equal(d.events.length, 0);
});

/* ---------- Speech filter ---------- */

test("talking is detected from the jaw rhythm", () => {
  const d = run((t) => ({ jaw: talking(t, 1000, 4000) }));
  assert.equal(d.speaking, false, "speaking should be false again after the talk ends");
  let sawSpeaking = false;
  const probe = new MicroDetector(CHANNELS);
  const noise = makeNoise(3);
  for (let t = 0; t <= 4000; t += DT) {
    probe.update(t, { jawOpen: { v: Math.max(0, talking(t, 500, 3500) + noise(0.01)) } }, 0, DEFAULT_CONFIG);
    if (t > 1500 && t < 3000 && probe.speaking) sawSpeaking = true;
  }
  assert.equal(sawSpeaking, true);
});

test("mouth and jaw movements are dropped while talking", () => {
  // The smile pulses follow the jaw, as they do in real speech.
  const sig = (t) => ({ jaw: talking(t, 1000, 4000), smileL: talking(t, 1000, 4000, 4, 0.25), smileR: talking(t, 1000, 4000, 4, 0.25) });
  const filtered = run(sig);
  assert.equal(filtered.events.filter((e) => e.group === "Mouth" || e.group === "Jaw").length, 0);
  const unfiltered = run(sig, { cfg: { ignoreSpeech: false } });
  assert.ok(unfiltered.events.some((e) => e.group === "Mouth" || e.group === "Jaw"), "turning the filter off should bring the movements back");
});

test("a brow raise during talking is still logged", () => {
  const d = run((t) => ({ jaw: talking(t, 1000, 4000), brow: pulse(t, 2500, 250, 0.25) }));
  assert.ok(d.events.some((e) => e.channel === "browInnerUp"));
});

test("a smile while the person is not talking is still logged", () => {
  const d = run((t) => ({ smileL: pulse(t, 2000, 300, 0.3), smileR: pulse(t, 2000, 300, 0.3) }));
  assert.ok(d.events.some((e) => e.channel === "mouthSmile"));
});

test("one slow jaw drop is not mistaken for talking", () => {
  const d = run((t) => ({ jaw: pulse(t, 2000, 300, 0.3), smileL: pulse(t, 2000, 300, 0.3), smileR: pulse(t, 2000, 300, 0.3) }));
  assert.ok(d.events.some((e) => e.channel === "jawOpen"));
  assert.ok(d.events.some((e) => e.channel === "mouthSmile"));
});

/* ---------- Grouping ---------- */

test("muscles that fire together become one movement", () => {
  const d = run((t) => ({
    brow: pulse(t, 2000, 250, 0.25),
    squint: pulse(t, 2030, 250, 0.2),
    smileL: pulse(t, 2060, 250, 0.3),
    smileR: pulse(t, 2060, 250, 0.3),
  }));
  assert.equal(d.events.length, 3);
  assert.equal(d.movements.length, 1);
  const m = d.movements[0];
  assert.equal(m.members.length, 3);
  assert.equal(m.members[0].channel, "mouthSmile", "strongest member first");
  assert.deepEqual([...m.areas].sort(), ["Brows", "Eyes", "Mouth"]);
  assert.ok(m.durationMs >= 250);
});

test("movements that are well separated stay separate", () => {
  const d = run((t) => ({ brow: pulse(t, 1500, 200, 0.2) + pulse(t, 3500, 300, 0.3) }));
  assert.equal(d.movements.length, 2);
});

test("an event that bridges two movements merges them", () => {
  // Two short pulses about 330 ms apart, joined by a long smile that overlaps both.
  const d = run((t) => ({
    brow: pulse(t, 2000, 120, 0.25),
    squint: pulse(t, 2330, 120, 0.25),
    smileL: pulse(t, 2000, 460, 0.3),
    smileR: pulse(t, 2000, 460, 0.3),
  }));
  assert.equal(d.movements.length, 1);
  assert.equal(d.movements[0].members.length, d.events.length);
});

test("clear() removes events and movements", () => {
  const d = run((t) => ({ brow: pulse(t, 2000, 250, 0.25) }));
  assert.ok(d.movements.length > 0);
  d.clear();
  assert.equal(d.events.length, 0);
  assert.equal(d.movements.length, 0);
});
