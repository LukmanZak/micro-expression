import { GROUPS, readings, type Reading } from "../lib/blendshapes";
import { expressionEngine } from "../lib/expression";
import type { MicroEvent, Summary } from "../lib/types";

type Props = { summary: Extract<Summary, { kind: "expression" }>; fps: string | null; source: string };

function Meter({ value, peak, tag }: { value: number; peak: number; tag?: string }) {
  return (
    <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      {tag && <span className="meter-tag">{tag}</span>}
      <div className="meter-track">
        <span className="meter-fill" style={{ width: `${Math.min(100, value * 100)}%` }} />
        <span className="meter-peak" style={{ left: `${Math.min(99, peak * 100)}%`, opacity: peak > 0.04 ? 1 : 0 }} />
      </div>
      <span className="meter-num">{Math.round(value * 100)}</span>
    </div>
  );
}

function RowView({ r }: { r: Reading }) {
  return (
    <div className="mrow">
      <div className="mrow-label">{r.label}</div>
      {r.value !== undefined ? (
        <Meter value={r.value} peak={r.peak ?? 0} />
      ) : (
        <>
          <Meter value={r.left ?? 0} peak={r.peakLeft ?? 0} tag="Left" />
          <Meter value={r.right ?? 0} peak={r.peakRight ?? 0} tag="Right" />
        </>
      )}
    </div>
  );
}

const fmtTime = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

const strength = (p: number) => (p < 0.2 ? "slight" : p < 0.45 ? "moderate" : "strong");

function EventRow({ e }: { e: MicroEvent }) {
  return (
    <li className="event">
      <span className="event-time">{fmtTime(e.at)}</span>
      <span className="event-what">
        {e.label}
        {e.side && <em> · {e.side}</em>}
        <small>{e.group}</small>
      </span>
      <span className="event-stat">
        <b>{Math.round(e.peak * 100)}</b>
        <small>{Math.round(e.durationMs)} ms · {strength(e.peak)}</small>
      </span>
    </li>
  );
}

export default function ExpressionPanel({ summary, fps, source }: Props) {
  const rows = readings(summary.shapes, summary.peaks);
  const active = [...rows].filter((r) => r.max >= 0.08).sort((a, b) => b.max - a.max).slice(0, 5);

  return (
    <>
      <div className="count">
        <span className="count-num">{active.length}</span>
        <span className="count-label">active muscle movements</span>
        {fps !== null && <span className="fps">{fps}</span>}
      </div>

      {!summary.present ? (
        <div className="faces-empty">
          {source === "camera" ? "Point one face at the camera." : source === "video" ? "Play the video to see results." : "Upload a photo showing one face."}
        </div>
      ) : (
        <>
          <div className="section">
            <h3>Most active</h3>
            {active.length === 0 ? <p className="hint">The face is at rest.</p> : active.map((r) => <RowView key={r.id} r={r} />)}
          </div>

          <div className="section groups">
            {GROUPS.map((g) => (
              <details key={g.name}>
                <summary>{g.name}</summary>
                {rows.filter((r) => r.group === g.name).map((r) => <RowView key={r.id} r={r} />)}
              </details>
            ))}
          </div>
          <p className="legend"><i /> The thin line marks the peak of the last second.</p>
        </>
      )}

      <div className="section events">
        <div className="events-head">
          <h3>Brief movements <span className="badge">{summary.events.length}</span></h3>
          <button className="link" onClick={() => expressionEngine.reset?.()} disabled={summary.events.length === 0 && !summary.locked}>Clear log</button>
        </div>
        {summary.locked && <p className="note">The log is locked to the full-frame analysis. Clear the log to return to live detection.</p>}
        {!summary.locked && summary.frameMs !== null && summary.frameMs > 70 && (
          <p className="note warn">Only {Math.round(1000 / summary.frameMs)} frames per second are being processed. Movements under 200 ms can be missed. For video, use Analyze every frame.</p>
        )}
        {summary.events.length === 0 ? (
          <p className="hint">Nothing yet. Movements that rise and fall in under 0.5 seconds are logged here.</p>
        ) : (
          <ul className="event-list">
            {[...summary.events].reverse().slice(0, 40).map((e) => <EventRow key={e.id} e={e} />)}
          </ul>
        )}
      </div>
    </>
  );
}
