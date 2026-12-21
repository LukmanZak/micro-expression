// Regenerates the README screenshots by driving headless Chrome (see scripts/chrome.mjs).
//
//   1. npm run dev            (in one terminal)
//   2. npm run screenshots    (in another)
//
// Options (environment variables): CHROME_PATH, APP_URL (see chrome.mjs) and
//   OUT_DIR       output folder (default docs/screenshots)
// Images are saved at 2x resolution.
import fs from "node:fs";
import path from "node:path";
import { launch } from "./chrome.mjs";

const OUT_DIR = process.env.OUT_DIR ?? "docs/screenshots";
fs.mkdirSync(OUT_DIR, { recursive: true });

const browser = await launch({ width: 1280, height: 800 });
const { js } = browser;
const shot = async (name) => {
  fs.writeFileSync(path.join(OUT_DIR, name), await browser.capture());
  console.log("saved", path.join(OUT_DIR, name));
};

try {
  await browser.open();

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

  // 5. Every-frame analysis -> brief-movement log, timeline, export
  await js("(async () => { find('button', 'Analyze every frame').click(); await sleep(800); await until(() => !document.querySelector('.analysis'), 180000); await sleep(800); document.querySelector('.events').scrollIntoView({ block: 'start' }); await sleep(500); })()");
  await shot("05-brief-movements.png");
  console.log("brief movements logged:", await js("document.querySelector('.badge')?.textContent"));

  // Self-check: the export buttons must produce a CSV and a JSON file.
  const exported = await js(`(async () => {
    const grabbed = [];
    const orig = URL.createObjectURL;
    URL.createObjectURL = (b) => { grabbed.push(b); return orig(b); };
    find('.export button', 'CSV').click();
    find('.export button', 'JSON').click();
    URL.createObjectURL = orig;
    return await Promise.all(grabbed.map(async (b) => ({ type: b.type, text: await b.text() })));
  })()`);
  for (const f of exported) console.log(f.type, "->", f.text.split(/\r?\n/).slice(0, 4).join(" | ").slice(0, 200));
  console.log("timeline marks:", await js("document.querySelectorAll('.tl-mark').length"));

  // 6. Mobile layout
  await browser.open(390, 844, true);
  await js("(async () => { find('.menu-item', 'Holistic').click(); await ready(); await loadSample(); await playAt(3.8, 3000); })()");
  await shot("06-mobile.png");
} finally {
  await browser.close();
}
