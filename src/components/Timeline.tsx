import { GROUPS } from "../lib/blendshapes";
import { strengthOf } from "../lib/exportLog";
import type { Movement } from "../lib/types";

const fmt = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}`;
};

/** One row per facial area. Each mark is a muscle event; darker means stronger. */
export default function Timeline({ movements, spanMs }: { movements: Movement[]; spanMs: number }) {
  const end = Math.max(spanMs, ...movements.map((m) => m.at + m.durationMs), 1000);
  const rows = GROUPS.map((g) => ({
    name: g.name,
    marks: movements.flatMap((m) => m.members.filter((e) => e.group === g.name).map((e) => ({ e, m }))),
  }));

  return (
    <div className="timeline" role="img" aria-label={`Timeline of ${movements.length} brief movements over ${fmt(end)}`}>
      {rows.map((r) => (
        <div className="tl-row" key={r.name}>
          <span className="tl-name">{r.name}</span>
          <div className="tl-track">
            {r.marks.map(({ e, m }) => (
              <span
                key={e.id}
                className="tl-mark"
                style={{
                  left: `${(e.at / end) * 100}%`,
                  width: `max(4px, ${(e.durationMs / end) * 100}%)`,
                  opacity: 0.35 + Math.min(1, e.peak / 0.4) * 0.65,
                }}
                title={`${fmt(m.at)} · ${e.label}${e.side ? ` (${e.side})` : ""} · ${Math.round(e.peak * 100)} · ${Math.round(e.durationMs)} ms · ${strengthOf(e.peak)}`}
              />
            ))}
          </div>
        </div>
      ))}
      <div className="tl-axis">
        <span />
        <div>
          <span>0:00</span>
          <span>{fmt(end / 2)}</span>
          <span>{fmt(end)}</span>
        </div>
      </div>
    </div>
  );
}
