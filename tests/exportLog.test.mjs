import test from "node:test";
import assert from "node:assert/strict";
import { toCsv, toJson, strengthOf } from "../src/lib/exportLog.ts";

const ev = (over) => ({ id: 1, channel: "browInnerUp", label: "Inner brow raise", group: "Brows", side: "", peak: 0.25, durationMs: 200, at: 2500, ...over });
const move = (members, over = {}) => ({
  id: 1,
  at: Math.min(...members.map((m) => m.at)),
  durationMs: 250,
  peak: members[0].peak,
  areas: [...new Set(members.map((m) => m.group))],
  members,
  ...over,
});
const META = { source: "sample.mp4", settings: { onset: 0.08, ignoreSpeech: true, blink: false }, spanMs: 10000 };

test("CSV has a header and one row per movement", () => {
  const csv = toCsv([move([ev()]), move([ev({ id: 2, at: 6000 })], { id: 2 })]);
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "id,start_s,duration_ms,peak,strength,areas,lead_muscle,side,other_muscles");
});

test("CSV values are formatted for a spreadsheet", () => {
  const csv = toCsv([move([ev({ label: "Eye squint", group: "Eyes", side: "left", peak: 0.31, at: 1234 })], { at: 1234, durationMs: 183.4, peak: 0.31 })]);
  assert.equal(csv.trim().split("\r\n")[1], "1,1.234,183,31,moderate,Eyes,Eye squint,left,");
});

test("CSV lists the other muscles and all areas", () => {
  const csv = toCsv([move([ev({ peak: 0.3 }), ev({ label: "Smile", group: "Mouth", peak: 0.2 }), ev({ label: "Eye squint", group: "Eyes", peak: 0.1 })])]);
  const row = csv.trim().split("\r\n")[1];
  assert.match(row, /,Brows; Mouth; Eyes,/);
  assert.match(row, /,Smile; Eye squint$/);
});

test("CSV quotes fields that contain commas or quotes", () => {
  const csv = toCsv([move([ev({ label: 'Say "hi", ok' })])]);
  assert.match(csv, /"Say ""hi"", ok"/);
});

test("an empty log still gives a valid CSV with only the header", () => {
  assert.equal(toCsv([]).trim().split("\r\n").length, 1);
});

test("JSON keeps every muscle, the settings, and the timeline length", () => {
  const j = JSON.parse(toJson([move([ev({ peak: 0.3, side: "left" }), ev({ label: "Smile", group: "Mouth", peak: 0.2 })])], META));
  assert.equal(j.source, "sample.mp4");
  assert.deepEqual(j.settings, META.settings);
  assert.equal(j.timelineSeconds, 10);
  assert.equal(j.movements.length, 1);
  assert.equal(j.movements[0].muscles.length, 2);
  assert.equal(j.movements[0].muscles[0].side, "left");
  assert.equal(j.movements[0].muscles[1].side, null);
  assert.equal(j.movements[0].peak, 30);
  assert.match(j.note, /not describe emotion/);
});

test("strength labels", () => {
  assert.equal(strengthOf(0.1), "slight");
  assert.equal(strengthOf(0.3), "moderate");
  assert.equal(strengthOf(0.6), "strong");
});

test("exported ids are numbered from 1 even when internal ids are not", () => {
  const moves = [move([ev()], { id: 11 }), move([ev({ at: 6000 })], { id: 14 })];
  const rows = toCsv(moves).trim().split("\r\n").slice(1);
  assert.deepEqual(rows.map((r) => r.split(",")[0]), ["1", "2"]);
  assert.deepEqual(JSON.parse(toJson(moves, META)).movements.map((m) => m.id), [1, 2]);
});
