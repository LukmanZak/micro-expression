// Regenerates the README screenshots by driving headless Chrome over the DevTools Protocol.
// No extra dependencies. Requires Node 22+ (global WebSocket/fetch) and a Chrome install.
//
//   1. npm run dev            (in one terminal)
//   2. npm run screenshots    (in another)
//
// Options (environment variables):
//   CHROME_PATH   path to chrome.exe / chrome / google-chrome (auto-detected when omitted)
//   APP_URL       app URL (default http://localhost:5173)
//   OUT_DIR       output folder (default docs/screenshots)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const APP_URL = process.env.APP_URL ?? "http://localhost:5173";
const OUT_DIR = process.env.OUT_DIR ?? "docs/screenshots";
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("Chrome not found. Set CHROME_PATH to your Chrome executable.");
  return found;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "shots-profile-"));
const chrome = spawn(
  findChrome(),
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--autoplay-policy=no-user-gesture-required",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--enable-unsafe-swiftshader",
    "about:blank",
  ],
  { stdio: "ignore" },
);

let ws;
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      page = targets.find((t) => t.type === "page");
    } catch {
      /* debugger not up yet */
    }
    if (!page) await sleep(250);
  }
  if (!page) throw new Error("Chrome debugger did not start");

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const i = ++id;
      pending.set(i, (d) => (d.error ? reject(new Error(`${method}: ${JSON.stringify(d.error)}`)) : resolve(d.result)));
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const js = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails));
    return r.result.value;
  };
  const shot = async (name) => {
    const r = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(r.data, "base64"));
    console.log("saved", path.join(OUT_DIR, name));
  };

  // Helpers that run inside the page.
  const HELPERS = `
    window.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    window.find = (sel, txt) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === txt);
    window.until = async (fn, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(150); } throw new Error("timeout waiting for condition"); };
    window.ready = async () => { await sleep(400); await until(() => document.querySelector(".status.ready")); };
    window.playAt = async (t, ms) => {
      await until(() => document.querySelector("video") && document.querySelector("video").readyState >= 1);
      const v = document.querySelector("video"); v.muted = true; v.currentTime = t; await v.play(); await until(() => v.readyState >= 2); await sleep(ms); v.pause(); await sleep(500);
    };
    window.loadSample = async () => { find("[role=tab]", "Video").click(); await sleep(300); const b = find("button", "Try the sample video"); if (b) b.click(); await sleep(600); };
    'ok'`;

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
  await send("Page.navigate", { url: APP_URL });
  await sleep(1500);
  await js(HELPERS);
  await js("ready()");

  // 1. Start screen
  await shot("01-start.png");

  // 2. Face detection on the sample video
  await js("(async () => { await loadSample(); await playAt(3.6, 2000); })()");
  await shot("02-face-detection.png");

  // 3. Holistic: face, body, and both hands
  await js("(async () => { find('.menu-item', 'Holistic').click(); await ready(); await loadSample(); await playAt(3.8, 3000); })()");
  await shot("03-holistic.png");

  // 4. Expression: live muscle movements
  await js("(async () => { find('.menu-item', 'Expression').click(); await ready(); await loadSample(); await playAt(3.6, 2500); })()");
  await shot("04-expression.png");

  // 5. Every-frame analysis -> brief-movement log
  await js("(async () => { find('button', 'Analyze every frame').click(); await sleep(800); await until(() => !document.querySelector('.analysis'), 180000); await sleep(800); document.querySelector('.events').scrollIntoView({ block: 'start' }); await sleep(500); })()");
  await shot("05-brief-movements.png");
  console.log("brief movements logged:", await js("document.querySelector('.badge')?.textContent"));

  // 6. Mobile layout
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: APP_URL });
  await sleep(1500);
  await js(HELPERS);
  await js("(async () => { await ready(); find('.menu-item', 'Holistic').click(); await ready(); await loadSample(); await playAt(3.8, 3000); })()");
  await shot("06-mobile.png");
} finally {
  try {
    ws?.close();
  } catch {
    /* already closed */
  }
  chrome.kill();
  await sleep(500);
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {
    /* profile still locked; the OS temp cleaner will remove it */
  }
}
