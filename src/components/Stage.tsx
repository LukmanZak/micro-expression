import { useCallback, useEffect, useRef, useState } from "react";
import { clearCanvas } from "../lib/draw";
import { emptySummary, type Engine, type Settings, type Summary } from "../lib/types";

export type Source = "camera" | "photo" | "video";

interface Props {
  engine: Engine;
  source: Source;
  settings: Settings;
  ready: boolean;
  sampleVideo?: { url: string; label: string };
  /** stat: short text such as "24 fps · 18 ms", or null */
  onResult: (summary: Summary, stat: string | null) => void;
  /** called with the loaded video's file name, or "" when it is removed */
  onVideoName?: (name: string) => void;
}

function FileButton({ label, accept, onFile, glass }: { label: string; accept: string; onFile: (f?: File | null) => void; glass?: boolean }) {
  return (
  <label className={`btn ${glass ? "glass" : "primary"}`}>
    {label}
    <input type="file" accept={accept} hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
  </label>
  );
}

type CamState = "idle" | "starting" | "on" | "error";

export default function Stage({ engine, source, settings, ready, sampleVideo, onResult, onVideoName }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onVideoNameRef = useRef(onVideoName);
  onVideoNameRef.current = onVideoName;
  // The video is released when this stage unmounts, so forget its name too.
  useEffect(() => () => onVideoNameRef.current?.(""), []);

  const [cam, setCam] = useState<CamState>("idle");
  const [camError, setCamError] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  /** null = not analyzing; 0–1 = progress of the every-frame analysis */
  const [analysis, setAnalysis] = useState<number | null>(null);
  const cancelRef = useRef(false);
  const [ratio, setRatio] = useState(4 / 3);

  const emptyResult = useCallback(() => {
    onResultRef.current(emptySummary(engine.kind), null);
  }, [engine]);

  /* ---------- Camera ---------- */
  const stopCamera = useCallback(() => {
    const v = videoRef.current;
    (v?.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
    if (v) v.srcObject = null;
    clearCanvas(canvasRef.current);
    setCam("idle");
  }, []);

  const startCamera = async () => {
    setCam("starting");
    setCamError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      setRatio(v.videoWidth / v.videoHeight);
      setCam("on");
    } catch (e) {
      const name = (e as DOMException).name;
      setCamError(
        name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access in your browser settings, then try again."
          : name === "NotFoundError"
            ? "No camera found. Connect a camera, then try again."
            : "The camera couldn't be opened. Close other apps that use the camera, then try again.",
      );
      setCam("error");
    }
  };

  useEffect(() => {
    if (source !== "camera") stopCamera();
    return () => {
      if (source === "camera") stopCamera();
    };
  }, [source, stopCamera]);

  /* ---------- Detection loop: camera & video ---------- */
  useEffect(() => {
    const live = source === "camera" ? cam === "on" : source === "video" && !!videoUrl;
    if (!live || !ready || analysis !== null) return;
    let raf = 0;
    let alive = true;
    let lastTime = -1;
    let frames = 0;
    let windowStart = performance.now();
    let lastEmit = 0;
    let fps: number | null = null;
    let ms: number | null = null;

    (async () => {
      await engine.load();
      await engine.setMode("VIDEO", settingsRef.current);
      if (!alive) return;
      const tick = () => {
        if (!alive) return;
        const v = videoRef.current;
        const c = canvasRef.current;
        if (v && c && v.readyState >= 2 && v.videoWidth && v.currentTime !== lastTime) {
          lastTime = v.currentTime;
          const s = settingsRef.current;
          try {
            const t1 = performance.now();
            const a = engine.video(v, t1, s);
            const took = performance.now() - t1;
            ms = ms === null ? took : ms * 0.85 + took * 0.15;
            a.draw(c, v.videoWidth, v.videoHeight, source === "camera" && s.mirror);
            frames++;
            const now = performance.now();
            if (now - windowStart >= 1000) {
              fps = Math.round((frames * 1000) / (now - windowStart));
              frames = 0;
              windowStart = now;
            }
            if (now - lastEmit > 120) {
              lastEmit = now;
              onResultRef.current(a.summary, fps === null || ms === null ? null : `${fps} fps · ${Math.round(ms)} ms`);
            }
          } catch (err) {
            console.error(err);
          }
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    })();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [engine, source, cam, videoUrl, ready, analysis]);

  /* ---------- Foto ---------- */
  const detectPhoto = useCallback(async () => {
    const img = imageRef.current;
    const c = canvasRef.current;
    if (!img || !c || !img.complete || !img.naturalWidth) return;
    await engine.load();
    const s = settingsRef.current;
    await engine.setMode("IMAGE", s);
    const a = engine.image(img, s);
    a.draw(c, img.naturalWidth, img.naturalHeight, false);
    onResultRef.current(a.summary, null);
  }, [engine]);

  useEffect(() => {
    if (source === "photo" && photoUrl && ready) void detectPhoto();
  }, [source, photoUrl, ready, settings, detectPhoto]);

  useEffect(() => {
    if (source !== "camera" && !(source === "photo" ? photoUrl : videoUrl)) emptyResult();
  }, [source, photoUrl, videoUrl, emptyResult]);

  /* ---------- File ---------- */
  const loadFile = (file?: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    setPhotoUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
  };

  const clearPhoto = () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
    clearCanvas(canvasRef.current);
  };

  const setVideo = (url: string, name: string) => {
    engine.reset?.();
    onVideoName?.(name);
    setVideoUrl((old) => {
      if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
      return url;
    });
  };

  const loadVideo = (file?: File | null) => {
    if (!file || !file.type.startsWith("video/")) return;
    setVideo(URL.createObjectURL(file), file.name);
  };

  const clearVideo = () => {
    if (videoUrl?.startsWith("blob:")) URL.revokeObjectURL(videoUrl);
    setVideoUrl(null);
    onVideoName?.("");
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    clearCanvas(canvasRef.current);
    engine.reset?.();
    emptyResult();
  };

  /* ---------- Analyze every frame (video file) ---------- */
  // Relies only on the "seeked" event, not timers or rendering, so it stays
  // fast even when the tab is in the background.
  const seekTo = (v: HTMLVideoElement, t: number) =>
    new Promise<void>((resolve) => {
      if (Math.abs(v.currentTime - t) < 1e-4) return resolve();
      v.addEventListener("seeked", () => resolve(), { once: true });
      v.currentTime = t;
    });

  /** Pixel fingerprint of the current frame (64×64), used to spot duplicate frames. */
  const frameSignature = (v: HTMLVideoElement, ctx: CanvasRenderingContext2D) => {
    ctx.drawImage(v, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    let h = 2166136261;
    for (let i = 0; i < d.length; i += 4) h = Math.imul(h ^ (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16)), 16777619);
    return h;
  };

  const analyzeAll = async () => {
    const v = videoRef.current;
    const c = canvasRef.current;
    if (!v || !c || !isFinite(v.duration) || !v.duration) return;
    cancelRef.current = false;
    setAnalysis(0);
    v.pause();
    try {
      await engine.load();
      engine.reset?.();
      await engine.setMode("IMAGE", settingsRef.current);
      await engine.setMode("VIDEO", settingsRef.current); // timestamps restart from zero
      const sig = document.createElement("canvas");
      sig.width = sig.height = 64;
      const sctx = sig.getContext("2d", { willReadFrequently: true })!;
      const STEP = 1 / 60; // finer than any video frame rate; duplicate frames are skipped
      const n = Math.floor(v.duration / STEP);
      let lastSig = 0;
      let k = 0;
      let last: Summary | null = null;
      for (let i = 0; i <= n; i++) {
        if (cancelRef.current) break;
        const t = Math.min(v.duration, i * STEP);
        await seekTo(v, t);
        const h = frameSignature(v, sctx);
        if (i > 0 && h === lastSig) {
          if (i % 6 === 0) setAnalysis(i / n);
          continue;
        }
        lastSig = h;
        const a = engine.video(v, ++k * 10, settingsRef.current, t * 1000);
        a.draw(c, v.videoWidth, v.videoHeight, false);
        last = a.summary;
        if (k % 3 === 0) onResultRef.current(a.summary, null);
        setAnalysis(i / n);
      }
      engine.lock?.();
      if (last) onResultRef.current(last.kind === "expression" ? { ...last, locked: true } : last, null);
      await engine.setMode("IMAGE", settingsRef.current);
      await engine.setMode("VIDEO", settingsRef.current);
      v.currentTime = 0;
    } catch (err) {
      console.error(err);
    } finally {
      setAnalysis(null);
    }
  };

  /* ---------- Render ---------- */
  const isCam = source === "camera";
  const isVideo = source === "video";
  const hasMedia = isCam ? cam === "on" : isVideo ? !!videoUrl : !!photoUrl;


  return (
    <div
      className={`stage ${dragging ? "is-dragging" : ""}`}
      style={hasMedia ? { aspectRatio: String(ratio) } : undefined}
      onDragOver={(e) => {
        if (!isCam) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (isCam) return;
        e.preventDefault();
        setDragging(false);
        if (isVideo) loadVideo(e.dataTransfer.files[0]);
        else loadFile(e.dataTransfer.files[0]);
      }}
    >
      <video
        ref={videoRef}
        className={`media ${isCam && settings.mirror ? "mirror" : ""}`}
        style={{ display: (isCam && cam === "on") || (isVideo && videoUrl) ? "block" : "none" }}
        src={isVideo && videoUrl ? videoUrl : undefined}
        controls={isVideo}
        loop={isVideo}
        playsInline
        muted
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (isVideo && v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
        }}
      />
      {!isCam && !isVideo && photoUrl && (
        <img
          ref={imageRef}
          className="media"
          src={photoUrl}
          alt="Photo being analyzed"
          onLoad={(e) => {
            const i = e.currentTarget;
            setRatio(i.naturalWidth / i.naturalHeight);
            void detectPhoto();
          }}
        />
      )}
      <canvas ref={canvasRef} className="overlay" style={{ display: hasMedia ? "block" : "none" }} />

      {analysis !== null && (
        <div className="analysis" role="status">
          <span>Analyzing {Math.round(analysis * 100)}%</span>
          <div className="bar"><span style={{ width: `${analysis * 100}%` }} /></div>
          <button onClick={() => { cancelRef.current = true; }}>Cancel</button>
        </div>
      )}

      {!hasMedia && (
        <div className="empty">
          {isVideo ? (
            <>
              <div className="empty-icon" aria-hidden>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5.5" width="13" height="13" rx="2.5"/><path d="m16.5 10.5 4-2.5v8l-4-2.5"/></svg>
              </div>
              <h2>Drop a video here</h2>
              <p>MP4, WebM, or MOV. The video is played and analyzed in your browser and is never uploaded.</p>
              <div className="empty-actions">
                <FileButton label="Choose a video" accept="video/*" onFile={loadVideo} />
                {sampleVideo && (
                  <button className="btn ghost" onClick={() => setVideo(sampleVideo.url, sampleVideo.url.split("/").pop() ?? "sample.mp4")}>
                    {sampleVideo.label}
                  </button>
                )}
              </div>
            </>
          ) : isCam ? (
            <>
              <div className="empty-icon" aria-hidden>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8a2 2 0 0 1 2-2h1.5l1-1.5h7L16.5 6H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.5"/></svg>
              </div>
              <h2>{cam === "error" ? "Camera is off" : "Start live detection"}</h2>
              <p>{cam === "error" ? camError : "Video stays on your device and is never uploaded."}</p>
              <button className="btn primary" onClick={startCamera} disabled={cam === "starting"}>
                {cam === "starting" ? "Opening camera…" : cam === "error" ? "Try again" : "Turn on camera"}
              </button>
            </>
          ) : (
            <>
              <div className="empty-icon" aria-hidden>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 4.5-4.5 3.5 3.5 3-3 5 5"/></svg>
              </div>
              <h2>Drop a photo here</h2>
              <p>JPG, PNG, or WebP. The photo is processed in your browser and is never sent to a server.</p>
              <FileButton label="Choose a photo" accept="image/*" onFile={loadFile} />
            </>
          )}
        </div>
      )}

      {hasMedia && analysis === null && (
        <div className={`stage-actions ${isVideo ? "top" : ""}`}>
          {isCam ? (
            <button className="btn glass" onClick={stopCamera}>Turn off camera</button>
          ) : isVideo ? (
            <>
              <FileButton glass label="Replace video" accept="video/*" onFile={loadVideo} />
              <button className="btn glass" onClick={clearVideo}>Remove</button>
              {engine.kind === "expression" && (
                <button className="btn glass" onClick={analyzeAll} disabled={!ready || analysis !== null}>
                  Analyze every frame
                </button>
              )}
            </>
          ) : (
            <>
              <FileButton glass label="Replace photo" accept="image/*" onFile={loadFile} />
              <button className="btn glass" onClick={clearPhoto}>Remove</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
