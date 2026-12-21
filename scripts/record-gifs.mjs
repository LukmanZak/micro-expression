// Records the demo GIFs used in the README.
//
//   1. npm run dev            (in one terminal)
//   2. npm run gifs           (in another)   or: npm run gifs -- face expression
//
// Scenes: face, holistic, expression, analysis (default: all). Writes docs/demo/<scene>.gif.
//
// The video is stepped frame by frame (seek, wait for the model, capture), so the result does not
// depend on how fast your computer is. Requires ffmpeg on PATH (or set FFMPEG) and Chrome.
// Options (environment variables): CHROME_PATH, APP_URL (see chrome.mjs), FFMPEG, OUT_DIR.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launch, sleep } from "./chrome.mjs";

const OUT_DIR = process.env.OUT_DIR ?? "docs/demo";
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const WIDTH = 1000;
const HEIGHT = 700;

/** What each scene shows. Times are positions in the sample video, in seconds. */
const SCENES = {
  face: { menu: "Face", from: 1.5, to: 8.5, stepMs: 100, feedMs: 100, settle: 200, fps: 10 },
  holistic: { menu: "Holistic", from: 2.5, to: 7.5, stepMs: 100, feedMs: 100, settle: 520, fps: 10 },
  // The movement detector wants a steady 30 fps feed, so every captured frame is preceded by two more.
  expression: { menu: "Expression", from: 2.0, to: 5.5, stepMs: 100, feedMs: 33.3, settle: 200, fps: 10 },
};
const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : [...Object.keys(SCENES), "analysis"];
for (const n of names) if (!(n in SCENES) && n !== "analysis") throw new Error(`Unknown scene "${n}". Use: ${[...Object.keys(SCENES), "analysis"].join(", ")}`);

fs.mkdirSync(OUT_DIR, { recursive: true });
const browser = await launch({ width: WIDTH, height: HEIGHT, scale: 1 });
const { js } = browser;

/** Stitch numbered PNGs into a small looping GIF. */
function encode(framesDir, fps, out, holdLast = 0) {
  const filter = [
    `fps=${fps}`,
    holdLast > 0 ? `tpad=stop_mode=clone:stop_duration=${holdLast}` : null,
    "split[a][b]",
  ]
    .filter(Boolean)
    .join(",");
  const vf = `${filter};[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
  const r = spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(framesDir, "%04d.png"), "-filter_complex", vf, "-loop", "0", out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr || r.error}`);
  const kb = Math.round(fs.statSync(out).size / 1024);
  console.log(`wrote ${out} (${kb} KB)`);
}

async function openScene(menu) {
  await browser.open();
  // The video is stepped frame by frame, so the live "N fps" readout would be meaningless here.
  // Keep the inference time, which is real, and drop the frame rate.
  await js(`new MutationObserver(() => {
    for (const el of document.querySelectorAll('.fps')) {
      const t = el.textContent;
      if (/^\\d+ fps · /.test(t)) el.textContent = t.replace(/^\\d+ fps · /, '');
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true }); 'ok'`);
  await js(`(async () => { find('.menu-item', ${JSON.stringify(menu)}).click(); await ready(); await loadSample(); const v = document.querySelector('video'); await until(() => v.readyState >= 2); v.muted = true; v.pause(); })()`);
}

async function recordStepped(name, sc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `frames-${name}-`));
  try {
    await openScene(sc.menu);
    const n = Math.round(((sc.to - sc.from) * 1000) / sc.stepMs);
    // Warm up on the first frames so the readout shows steady-state numbers.
    await js(`(async () => { for (let i = 0; i < 6; i++) await seekTo(${sc.from} - ${(6 - 0) * sc.feedMs} / 1000 + i * ${sc.feedMs} / 1000, ${sc.settle}); })()`);
    for (let i = 0; i < n; i++) {
      const t = sc.from + (i * sc.stepMs) / 1000;
      // Feed the model at feedMs intervals up to this frame, then capture it.
      const feeds = Math.max(1, Math.round(sc.stepMs / sc.feedMs));
      const times = Array.from({ length: feeds }, (_, k) => (t - ((feeds - 1 - k) * sc.feedMs) / 1000).toFixed(4));
      await js(`(async () => { for (const t of ${JSON.stringify(times)}) await seekTo(Number(t), ${sc.settle}); })()`);
      fs.writeFileSync(path.join(dir, `${String(i + 1).padStart(4, "0")}.png`), await browser.capture(1));
      if ((i + 1) % 10 === 0) console.log(`  ${name}: ${i + 1}/${n}`);
    }
    encode(dir, sc.fps, path.join(OUT_DIR, `${name}.gif`));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** The every-frame analysis, as a time-lapse that ends on the finished log, timeline and export. */
async function recordAnalysis() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frames-analysis-"));
  let i = 0;
  const grab = async () => fs.writeFileSync(path.join(dir, `${String(++i).padStart(4, "0")}.png`), await browser.capture(1));
  try {
    await openScene("Expression");
    await js("(async () => { await seekTo(0.2, 300); })()");
    for (let k = 0; k < 6; k++) await grab(); // the starting point
    await js("find('button', 'Analyze every frame').click()");
    await sleep(600);
    const started = Date.now();
    // Capture each time the progress has advanced by another 2.5%. Fewer captures also keep
    // them from slowing the analysis down.
    let mark = 0;
    for (;;) {
      const pct = await js("(() => { const el = document.querySelector('.analysis'); return el ? Number((el.innerText.match(/(\\d+)%/) || [])[1] ?? 0) : -1; })()");
      if (pct < 0) break;
      if (pct >= mark) {
        await grab();
        mark = pct + 2.5;
      }
      await sleep(200);
      if (Date.now() - started > 420000) throw new Error("analysis did not finish");
    }
    await sleep(600);
    await js("document.querySelector('.events').scrollIntoView({ block: 'start' })");
    await sleep(500);
    for (let k = 0; k < 24; k++) await grab(); // hold on the result
    console.log(`  analysis: ${i} frames`);
    // The analysis takes about a minute in real time, so this is a time-lapse.
    encode(dir, 8, path.join(OUT_DIR, "analysis.gif"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

try {
  for (const name of names) {
    console.log(`recording ${name}…`);
    if (name === "analysis") await recordAnalysis();
    else await recordStepped(name, SCENES[name]);
  }
} finally {
  await browser.close();
}
