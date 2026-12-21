import { useEffect, useState } from "react";
import Stage, { type Source } from "./components/Stage";
import ExpressionPanel from "./components/ExpressionPanel";
import { engines } from "./lib/engines";
import { emptySummary, type Kind, type Settings, type Summary } from "./lib/types";

const SAMPLE_VIDEO = { url: `${import.meta.env.BASE_URL}samples/sample.mp4`, label: "Try the sample video" };

const KIND_LABEL: Record<Kind, string> = { face: "Face", holistic: "Holistic", expression: "Expression" };

export default function App() {
  const [kind, setKind] = useState<Kind>("face");
  const [source, setSource] = useState<Source>("camera");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [summary, setSummary] = useState<Summary>(emptySummary("face"));
  const [fps, setFps] = useState<string | null>(null);
  const [videoName, setVideoName] = useState("");
  const [settings, setSettings] = useState<Settings>({
    threshold: 0.5,
    mirror: true,
    boxes: true,
    keypoints: true,
    face: true,
    pose: true,
    hands: true,
    onset: 0.08,
    blink: false,
    ignoreSpeech: true,
  });

  const engine = engines[kind];

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    engine.load().then(
      () => !cancelled && setStatus("ready"),
      () => !cancelled && setStatus("error"),
    );
    return () => {
      cancelled = true;
    };
  }, [engine]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  const reset = (next: Source | null, nextKind: Kind) => {
    if (next) setSource(next);
    setSummary(emptySummary(nextKind));
    setFps(null);
  };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/><circle cx="9.5" cy="10.5" r=".6" fill="currentColor"/><circle cx="14.5" cy="10.5" r=".6" fill="currentColor"/><path d="M9.5 14.5c.7.7 1.5 1 2.5 1s1.8-.3 2.5-1"/></svg>
          </span>
          <span className="brand-name">Face Detection</span>
        </div>

        <nav className="menu" aria-label="Menu">
          {(["face", "holistic", "expression"] as Kind[]).map((k) => (
            <button
              key={k}
              className={kind === k ? "menu-item active" : "menu-item"}
              aria-current={kind === k ? "page" : undefined}
              onClick={() => {
                setKind(k);
                reset(null, k);
              }}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </nav>

        <div className={`status ${status}`} role="status">
          <span className="dot" />
          {status === "loading" && "Loading model…"}
          {status === "ready" && "Model ready"}
          {status === "error" && "Model failed to load"}
        </div>
      </header>

      <main className="layout">
        <section className="main-col">
          <div className="tabs" role="tablist" aria-label="Input source">
            {(["camera", "photo", "video"] as Source[]).map((s) => (
              <button
                key={s}
                role="tab"
                aria-selected={source === s}
                className={source === s ? "tab active" : "tab"}
                onClick={() => reset(s, kind)}
              >
                {s === "camera" ? "Camera" : s === "photo" ? "Photo" : "Video"}
              </button>
            ))}
          </div>
          <Stage
            key={kind}
            engine={engine}
            source={source}
            settings={settings}
            ready={status === "ready"}
            sampleVideo={SAMPLE_VIDEO}
            onVideoName={setVideoName}
            onResult={(sum, r) => {
              setSummary(sum);
              setFps(r);
            }}
          />
          {status === "error" && (
            <p className="error-note">The model couldn't be loaded. Reload the page; if it keeps failing, check the files in public/models.</p>
          )}
        </section>

        <aside className="panel">
          {summary.kind === "face" ? (
            <FaceResult summary={summary} fps={fps} source={source} />
          ) : summary.kind === "holistic" ? (
            <HolisticResult summary={summary} fps={fps} />
          ) : (
            <ExpressionPanel summary={summary} fps={fps} source={source} sourceName={videoName} config={{ onset: settings.onset, ignoreSpeech: settings.ignoreSpeech, blink: settings.blink }} />
          )}

          <div className="controls">
            <div className="control">
              <div className="control-head">
                <label htmlFor="thr">Confidence threshold</label>
                <output>{Math.round(settings.threshold * 100)}%</output>
              </div>
              <input
                id="thr"
                type="range"
                min={0.1}
                max={0.95}
                step={0.05}
                value={settings.threshold}
                onChange={(e) => set("threshold", Number(e.target.value))}
              />
              <p className="hint">
                {kind === "face"
                  ? "Raise it if you see false boxes; lower it if faces go undetected."
                  : kind === "holistic"
                    ? "Lower it if the body or hands keep dropping out; raise it if points appear in the wrong places."
                    : "Lower it if the face drops out when you turn your head or the light is dim."}
              </p>
            </div>

            {kind === "face" ? (
              <>
                <Switch label="Face boxes" checked={settings.boxes} onChange={(v) => set("boxes", v)} />
                <Switch label="Face keypoints" checked={settings.keypoints} onChange={(v) => set("keypoints", v)} />
              </>
            ) : kind === "expression" ? (
              <>
                <div className="control">
                  <div className="control-head">
                    <label htmlFor="onset">Brief-movement threshold</label>
                    <output>{Math.round(settings.onset * 100)}</output>
                  </div>
                  <input id="onset" type="range" min={0.03} max={0.25} step={0.01} value={settings.onset} onChange={(e) => set("onset", Number(e.target.value))} />
                  <p className="hint">A movement is logged only when it rises at least this far above its resting position. Lower is more sensitive, but it also logs more noise.</p>
                </div>
                <Switch label="Face outline" checked={settings.face} onChange={(v) => set("face", v)} />
                <Switch label="Ignore mouth movements while talking" checked={settings.ignoreSpeech} onChange={(v) => set("ignoreSpeech", v)} />
                <Switch label="Count blinks and gaze shifts" checked={settings.blink} onChange={(v) => set("blink", v)} />
              </>
            ) : (
              <>
                <Switch label="Face outline" checked={settings.face} onChange={(v) => set("face", v)} />
                <Switch label="Body skeleton" checked={settings.pose} onChange={(v) => set("pose", v)} />
                <Switch label="Hands" checked={settings.hands} onChange={(v) => set("hands", v)} />
              </>
            )}
            {source === "camera" && <Switch label="Mirror camera" checked={settings.mirror} onChange={(v) => set("mirror", v)} />}
          </div>

          <p className="foot">
            {kind === "face"
              ? "Runs on your device with MediaPipe BlazeFace. Works with multiple faces in one image."
              : kind === "expression"
                ? "Runs on your device with MediaPipe Face Landmarker (52 blendshapes). Values from 0 to 100 show how far a muscle moves, not what someone feels. Most accurate with one face looking at the camera in good light."
                : "Runs on your device with MediaPipe Holistic. Tracks the one person who is most clearly visible: face, body, and both hands. Most accurate when they are close and visible from the waist up."}
          </p>
        </aside>
      </main>
    </div>
  );
}

function FaceResult({ summary, fps, source }: { summary: Extract<Summary, { kind: "face" }>; fps: string | null; source: Source }) {
  const faces = summary.faces;
  return (
    <>
      <div className="count">
        <span className="count-num">{faces.length}</span>
        <span className="count-label">{faces.length === 1 ? "face detected" : "faces detected"}</span>
        {fps !== null && <span className="fps">{fps}</span>}
      </div>
      <ul className="faces">
        {faces.length === 0 && (
          <li className="faces-empty">
            {source === "camera" ? "Point a face at the camera." : source === "video" ? "Play the video to see results." : "Upload a photo to see results."}
          </li>
        )}
        {faces.map((f, i) => {
          const score = Math.round((f.categories[0]?.score ?? 0) * 100);
          return (
            <li key={i} className="face">
              <div className="face-row">
                <span>Face {i + 1}</span>
                <strong>{score}%</strong>
              </div>
              <div className="bar"><span style={{ width: `${score}%` }} /></div>
              {f.boundingBox && (
                <div className="face-meta">{Math.round(f.boundingBox.width)} × {Math.round(f.boundingBox.height)} px</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function HolisticResult({ summary, fps }: { summary: Extract<Summary, { kind: "holistic" }>; fps: string | null }) {
  const rows = [
    { name: "Face", n: summary.face, total: 478, color: "#141a24" },
    { name: "Body", n: summary.pose, total: 33, color: "#2f5bff" },
    { name: "Left hand", n: summary.left, total: 21, color: "#ff9f1c" },
    { name: "Right hand", n: summary.right, total: 21, color: "#19c37d" },
  ];
  const found = rows.filter((r) => r.n > 0).length;
  return (
    <>
      <div className="count">
        <span className="count-num">{found}</span>
        <span className="count-label">of 4 parts tracked</span>
        {fps !== null && <span className="fps">{fps}</span>}
      </div>
      <ul className="faces">
        {rows.map((r) => (
          <li key={r.name} className={`face part ${r.n ? "on" : "off"}`}>
            <div className="face-row">
              <span className="part-name"><i style={{ background: r.color }} />{r.name}</span>
              <strong>{r.n ? `${r.n} points` : "Not visible"}</strong>
            </div>
            <div className="bar"><span style={{ width: `${(r.n / r.total) * 100}%`, background: r.color }} /></div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden />
    </label>
  );
}
