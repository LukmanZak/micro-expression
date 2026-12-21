// Shared helper for the screenshot and GIF scripts: drives headless Chrome over the DevTools
// Protocol with no extra dependencies. Needs Node 22+ (global WebSocket and fetch).
//
// Environment variables:
//   CHROME_PATH   path to Chrome (auto-detected when omitted)
//   APP_URL       where the app is running (default http://localhost:5173)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const APP_URL = process.env.APP_URL ?? "http://localhost:5173";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

/** Functions that run inside the page. Install them again after every navigation. */
export const PAGE_HELPERS = `
  window.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.find = (sel, txt) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === txt);
  window.until = async (fn, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(150); } throw new Error("timeout waiting for condition"); };
  window.ready = async () => { await sleep(400); await until(() => document.querySelector(".status.ready")); };
  window.playAt = async (t, ms) => {
    await until(() => document.querySelector("video") && document.querySelector("video").readyState >= 1);
    const v = document.querySelector("video"); v.muted = true; v.currentTime = t; await v.play(); await until(() => v.readyState >= 2); await sleep(ms); v.pause(); await sleep(500);
  };
  // Headless Chrome sometimes fails to decode the video on the first try ("Format error"), so retry.
  window.loadSample = async () => {
    find("[role=tab]", "Video").click(); await sleep(300);
    for (let attempt = 0; attempt < 5; attempt++) {
      const b = find("button", "Try the sample video"); if (b) b.click();
      await sleep(600);
      const v = document.querySelector("video");
      if (v) { try { await until(() => v.readyState >= 2 || v.error, 8000); } catch { /* try again */ } if (v.readyState >= 2) return; }
      const rm = find("button", "Remove"); if (rm) rm.click();
      await sleep(400);
    }
    throw new Error("the sample video would not load");
  };
  // Jump to a time and wait until the frame is decoded, then let the app process it.
  window.seekTo = async (t, settle) => {
    const v = document.querySelector("video");
    await until(() => v.readyState >= 1);
    if (Math.abs(v.currentTime - t) > 1e-3) {
      await Promise.race([
        new Promise((r) => { v.addEventListener("seeked", r, { once: true }); v.currentTime = t; }),
        sleep(5000).then(() => { throw new Error("seek to " + t + " did not finish"); }),
      ]);
    }
    await sleep(settle);
  };
  'ok'`;

/**
 * Start headless Chrome with a page of the given size. Returns helpers; call close() when done.
 * The page is rendered at scale 1 and captures are enlarged, because Chrome 159 headless cannot
 * decode video when the page itself is rendered at a device scale factor of 2 ("Format error").
 */
export async function launch({ width, height, mobile = false, scale = 2 }) {
  const PORT = 9333;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "chrome-profile-"));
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
      "--disable-accelerated-video-decode", // GPU video decoding can fail in headless Chrome
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  let page;
  for (let i = 0; i < 60 && !page; i++) {
    try {
      page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page");
    } catch {
      /* debugger not up yet */
    }
    if (!page) await sleep(250);
  }
  if (!page) {
    chrome.kill();
    throw new Error("Chrome debugger did not start");
  }

  const ws = new WebSocket(page.webSocketDebuggerUrl);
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
    if (r.exceptionDetails) {
      const what = JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails);
      // Show what the page looked like, to make failures easy to diagnose.
      const state = await send("Runtime.evaluate", {
        expression: `JSON.stringify({ video: (() => { const v = document.querySelector("video"); return v && { ready: v.readyState, paused: v.paused, t: v.currentTime, err: v.error && v.error.message }; })(), status: document.querySelector(".status")?.textContent, text: document.body.innerText.slice(0, 160) })`,
        returnByValue: true,
      }).catch(() => null);
      throw new Error(what + "\npage state: " + (state?.result?.value ?? "unavailable"));
    }
    return r.result.value;
  };

  /** Open the app at the given viewport size and install the page helpers. */
  async function open(w = width, h = height, isMobile = mobile) {
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: isMobile });
    await send("Page.navigate", { url: APP_URL });
    await sleep(1500);
    await js(PAGE_HELPERS);
    await js("ready()");
  }

  /** The current viewport as a PNG buffer, enlarged by `scale`. */
  async function capture(factor = scale) {
    const vp = await js("({ x: scrollX, y: scrollY, w: innerWidth, h: innerHeight })");
    const r = await send("Page.captureScreenshot", { format: "png", clip: { x: vp.x, y: vp.y, width: vp.w, height: vp.h, scale: factor } });
    return Buffer.from(r.data, "base64");
  }

  async function close() {
    try {
      ws.close();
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

  return { send, js, open, capture, close };
}
