import type { Movement } from "./microMovement";

export interface ExportMeta {
  /** where the log came from, for example the file name */
  source: string;
  /** detector settings used, so the result can be reproduced */
  settings: { onset: number; ignoreSpeech: boolean; blink: boolean };
  /** length of the analysed timeline (ms) */
  spanMs: number;
}

export const strengthOf = (peak: number) => (peak < 0.2 ? "slight" : peak < 0.45 ? "moderate" : "strong");

const COLUMNS = ["id", "start_s", "duration_ms", "peak", "strength", "areas", "lead_muscle", "side", "other_muscles"] as const;

/** Quote a CSV field when it holds a comma, quote, or line break. */
function field(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per movement. Peak is on the 0 to 100 scale, start is in seconds. */
export function toCsv(movements: Movement[]): string {
  const rows = movements.map((m, i) => {
    const lead = m.members[0];
    return [
      i + 1, // numbered from 1 in the file, whatever the internal ids are
      (m.at / 1000).toFixed(3),
      Math.round(m.durationMs),
      Math.round(m.peak * 100),
      strengthOf(m.peak),
      m.areas.join("; "),
      lead.label,
      lead.side,
      m.members.slice(1).map((o) => o.label).join("; "),
    ];
  });
  return [COLUMNS.join(","), ...rows.map((r) => r.map(field).join(","))].join("\r\n") + "\r\n";
}

/** Full detail, including every muscle in each movement and the settings used. */
export function toJson(movements: Movement[], meta: ExportMeta): string {
  const out = {
    note: "Muscle movements only. These values do not describe emotion or intent.",
    exportedAt: new Date().toISOString(),
    source: meta.source,
    settings: meta.settings,
    timelineSeconds: Number((meta.spanMs / 1000).toFixed(3)),
    movements: movements.map((m, i) => ({
      id: i + 1,
      startSeconds: Number((m.at / 1000).toFixed(3)),
      durationMs: Math.round(m.durationMs),
      peak: Math.round(m.peak * 100),
      strength: strengthOf(m.peak),
      areas: m.areas,
      muscles: m.members.map((e) => ({
        muscle: e.label,
        area: e.group,
        side: e.side || null,
        peak: Math.round(e.peak * 100),
        startSeconds: Number((e.at / 1000).toFixed(3)),
        durationMs: Math.round(e.durationMs),
      })),
    })),
  };
  return JSON.stringify(out, null, 2) + "\n";
}

/** Save text as a file through the browser. Must be called from a click handler. */
export function download(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
