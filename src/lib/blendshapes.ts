export interface Row {
  id: string;
  label: string;
  /** true when there is a left/right pair (id + "Left" / "Right") */
  pair?: boolean;
}

export interface Group {
  name: string;
  /** driven by speech, so it can be filtered while the person is talking */
  speech?: boolean;
  rows: Row[];
}

/** Grouped by facial area. 0 = at rest, 1 = full movement. */
export const GROUPS: Group[] = [
  {
    name: "Brows",
    rows: [
      { id: "browInnerUp", label: "Inner brow raise" },
      { id: "browOuterUp", label: "Outer brow raise", pair: true },
      { id: "browDown", label: "Brow lower", pair: true },
    ],
  },
  {
    name: "Eyes",
    rows: [
      { id: "eyeBlink", label: "Blink", pair: true },
      { id: "eyeWide", label: "Eyes widen", pair: true },
      { id: "eyeSquint", label: "Eye squint", pair: true },
      { id: "eyeLookUp", label: "Look up", pair: true },
      { id: "eyeLookDown", label: "Look down", pair: true },
      { id: "eyeLookIn", label: "Look inward", pair: true },
      { id: "eyeLookOut", label: "Look outward", pair: true },
    ],
  },
  {
    name: "Cheeks and nose",
    rows: [
      { id: "cheekSquint", label: "Cheek raise", pair: true },
      { id: "cheekPuff", label: "Cheek puff" },
      { id: "noseSneer", label: "Nose wrinkle", pair: true },
    ],
  },
  {
    name: "Mouth",
    speech: true,
    rows: [
      { id: "mouthSmile", label: "Smile", pair: true },
      { id: "mouthFrown", label: "Mouth corner down", pair: true },
      { id: "mouthDimple", label: "Dimple", pair: true },
      { id: "mouthStretch", label: "Lip stretch", pair: true },
      { id: "mouthPress", label: "Lip press", pair: true },
      { id: "mouthUpperUp", label: "Upper lip raise", pair: true },
      { id: "mouthLowerDown", label: "Lower lip drop", pair: true },
      { id: "mouthPucker", label: "Pucker" },
      { id: "mouthFunnel", label: "Funnel" },
      { id: "mouthClose", label: "Lips closed" },
      { id: "mouthRollUpper", label: "Upper lip roll" },
      { id: "mouthRollLower", label: "Lower lip roll" },
      { id: "mouthShrugUpper", label: "Upper lip shrug" },
      { id: "mouthShrugLower", label: "Lower lip shrug" },
      { id: "mouthLeft", label: "Mouth shift left" },
      { id: "mouthRight", label: "Mouth shift right" },
    ],
  },
  {
    name: "Jaw",
    speech: true,
    rows: [
      { id: "jawOpen", label: "Jaw open" },
      { id: "jawForward", label: "Jaw forward" },
      { id: "jawLeft", label: "Jaw shift left" },
      { id: "jawRight", label: "Jaw shift right" },
    ],
  },
];

export interface Reading {
  id: string;
  label: string;
  group: string;
  left?: number;
  right?: number;
  value?: number;
  peakLeft?: number;
  peakRight?: number;
  peak?: number;
  /** larger of the two sides, used for sorting */
  max: number;
}

export function readings(shapes: Record<string, number>, peaks: Record<string, number>): Reading[] {
  const out: Reading[] = [];
  for (const g of GROUPS) {
    for (const r of g.rows) {
      if (r.pair) {
        const l = shapes[`${r.id}Left`] ?? 0;
        const rt = shapes[`${r.id}Right`] ?? 0;
        out.push({ id: r.id, label: r.label, group: g.name, left: l, right: rt, peakLeft: peaks[`${r.id}Left`] ?? 0, peakRight: peaks[`${r.id}Right`] ?? 0, max: Math.max(l, rt) });
      } else {
        const v = shapes[r.id] ?? 0;
        out.push({ id: r.id, label: r.label, group: g.name, value: v, peak: peaks[r.id] ?? 0, max: v });
      }
    }
  }
  return out;
}
