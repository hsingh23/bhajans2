// Writes src/timing.json: each scene's length from its voiceover take and
// footage, so the edit re-times itself when a take or a clip is redone.
//   node capture/timing.mjs   (from videos/walkthrough)
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const FPS = 30;
const LEAD = 0.6; // picture before the voice starts
const TAIL = 1.0; // breath after the voice ends
const SAMPLE_GAP = 0.4; // samples scene: pause between the voice and the sample
const MAX_RATE = 1.6; // fastest a clip may play to fit its line

const scenes = JSON.parse(fs.readFileSync("src/scenes.json", "utf8"));
const footage = JSON.parse(fs.readFileSync("public/footage/index.json", "utf8"));
const probe = (file) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString());
const mark = (clip, m, fallback) => (m === undefined ? fallback : typeof m === "number" ? m : footage[clip].marks[m]);

const sample = probe("public/audio/sample-ending-n.mp3");
const out = scenes.map((s) => {
  const vo = probe(`public/audio/vo-norm/${s.id}.mp3`);
  const clip = footage[s.clip];
  const from = mark(s.clip, s.from, 0);
  const to = mark(s.clip, s.to, clip.duration);
  const clipLen = to - from;
  const talk = LEAD + vo + (s.sampleAudio ? SAMPLE_GAP + sample : 0) + TAIL;
  const rate = Math.min(MAX_RATE, Math.max(1, clipLen / talk));
  const dur = Math.max(talk, clipLen / rate);
  return { id: s.id, vo, voAt: LEAD, from, clipLen, rate, sampleAt: s.sampleAudio ? LEAD + vo + SAMPLE_GAP : null, frames: Math.ceil(dur * FPS) };
});
fs.writeFileSync("src/timing.json", JSON.stringify({ fps: FPS, sample, endCard: 4.5, scenes: out }, null, 2));
const total = out.reduce((a, s) => a + s.frames, 0) / FPS;
for (const s of out) console.log(s.id.padEnd(16), (s.frames / FPS).toFixed(1).padStart(5), "s  rate", s.rate.toFixed(2));
console.log("total", total.toFixed(1), "s");
