#!/usr/bin/env bun
// Cut dead air (and, on request, earlier retakes) out of a talking recording,
// then prove the cut by re-transcribing it and diffing against the source.
// The pattern comes from Cole Medin's edit-video skill (see README.md); here
// Deepgram (`dg`) does the transcription and ffmpeg does the cutting.
//
//   bun videos/edit/edit.ts run <video> [--ws <dir>] [--min 0.6] [--keep 0.25] [--drop-retakes]
//   bun videos/edit/edit.ts transcribe|plan|render|validate <ws>
//
// A workspace holds: source.json, words.json, plan.json, overrides.json (optional,
// hand edits), clean.mp4, out-words.json, report.json and report.md.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

type Word = { w: string; s: number; e: number };
type Range = [number, number];
type Removal = { a: number; b: number; why: string };
type Plan = { duration: number; keep: Range[]; removed: Removal[]; retakes: { first: number; again: number; text: string }[] };

// Deepgram word ends run early and starts a little late, so cuts stay this far
// from speech (seconds). The validator catches anything these miss.
const PRE = 0.12; // kept before a word starts
const POST = 0.25; // kept after a word ends
const FADE_IN = 0.008;
const FADE_OUT = 0.015;
const MIN_MATCH = 0.9; // share of kept words that must come back from the re-transcript
const RETAKE_WORDS = 6; // segments starting with the same 6 words are retakes
const RETAKE_LOOKAHEAD = 3;

function sh(cmd: string, args: string[], opts: { input?: Buffer } = {}) {
  const r = spawnSync(cmd, args, { maxBuffer: 1 << 28, input: opts.input });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 4).join(" ")} failed: ${r.stderr?.toString().slice(-400)}`);
  return r.stdout.toString();
}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8"));
const writeJson = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
const round = (n: number) => Math.round(n * 1000) / 1000;
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

function duration(file: string) {
  return Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).trim());
}

/** Word-level transcript from Deepgram nova-3, as [{ w, s, e }]. */
function transcribe(media: string, leadSilence = 0): Word[] {
  // 16 kHz mono WAV; a little leading silence helps the first word land.
  const tmp = join(process.env.TMPDIR || "/tmp", `edit-${process.pid}-${Date.now()}.wav`);
  sh("ffmpeg", ["-v", "error", "-y", "-i", media, "-vn", "-ac", "1", "-ar", "16000", ...(leadSilence ? ["-af", `adelay=${leadSilence * 1000}:all=1`] : []), tmp]);
  const out = sh("dg", ["-o", "json", "--non-interactive", "listen", tmp, "--model", "nova-3"]);
  sh("rm", ["-f", tmp]);
  const words = JSON.parse(out.slice(out.indexOf("{"))).results.channels[0].alternatives[0].words as {
    punctuated_word?: string;
    word: string;
    start: number;
    end: number;
  }[];
  return words.map((x) => ({ w: x.punctuated_word || x.word, s: round(x.start - leadSilence), e: round(x.end - leadSilence) }));
}

/** Runs of words with less than `gap` seconds between them. */
function segments(words: Word[], gap: number) {
  const out: { from: number; to: number }[] = [];
  words.forEach((word, i) => {
    if (i && word.s - words[i - 1].e < gap) out[out.length - 1].to = i;
    else out.push({ from: i, to: i });
  });
  return out;
}

/**
 * The edit decision list. Dead air: any gap of at least `min` seconds between
 * words shrinks to `keep` seconds. Retakes: a segment whose first 6 words
 * reappear at the start of one of the next 3 segments is flagged, and with
 * dropRetakes the earlier take is removed (the later take is usually the clean
 * one). overrides.json can add { drop: [[a, b]], keep: [[a, b]] } by hand.
 */
function plan(words: Word[], total: number, { min = 0.6, keep = 0.25, dropRetakes = false, overrides = {} as { drop?: Range[]; keep?: Range[] } } = {}): Plan {
  const removed: Removal[] = [];
  if (!words.length) return { duration: total, keep: [[0, total]], removed, retakes: [] };
  // Head and tail
  if (words[0].s - PRE > 0.05) removed.push({ a: 0, b: words[0].s - PRE, why: "lead-in" });
  if (total - (words.at(-1)!.e + POST) > 0.05) removed.push({ a: words.at(-1)!.e + POST, b: total, why: "tail" });
  // Dead air between words
  for (let i = 1; i < words.length; i += 1) {
    const gap = words[i].s - words[i - 1].e;
    if (gap < min) continue;
    // Keep `keep` seconds of the pause, never less than the speech padding.
    const a = words[i - 1].e + Math.max(POST, keep / 2);
    const b = words[i].s - Math.max(PRE, keep / 2);
    if (b - a > 0.05) removed.push({ a, b, why: `pause ${gap.toFixed(2)}s` });
  }
  // Retakes
  const segs = segments(words, min);
  const size = (k: number) => segs[k].to - segs[k].from + 1;
  const opening = (k: number, n: number) => words.slice(segs[k].from, segs[k].from + n).map((x) => norm(x.w)).join(" ");
  const retakes: Plan["retakes"] = [];
  segs.forEach((seg, k) => {
    for (let j = k + 1; j <= Math.min(k + RETAKE_LOOKAHEAD, segs.length - 1); j += 1) {
      // Same opening words, compared over the shorter of the two (a false
      // start is often cut off after 3 or 4 words), and at least 3 words.
      const n = Math.min(RETAKE_WORDS, size(k), size(j));
      if (n >= 3 && opening(k, n) === opening(j, n)) {
        retakes.push({ first: round(words[seg.from].s), again: round(words[segs[j].from].s), text: opening(k, n) });
        if (dropRetakes) removed.push({ a: words[seg.from].s - PRE, b: words[segs[j].from].s - PRE, why: `retake of "${opening(k, n)}"` });
        break;
      }
    }
  });
  for (const [a, b] of overrides.drop || []) removed.push({ a, b, why: "override" });
  // Merge removals, then give back anything overrides.keep protects.
  const merged = mergeRanges(removed.map((r) => [Math.max(0, r.a), Math.min(total, r.b)] as Range));
  const cut = subtract(merged, overrides.keep || []);
  const kept = subtract([[0, total]], cut).filter(([a, b]) => b - a > 0.05);
  return { duration: total, keep: kept.map(([a, b]) => [round(a), round(b)]), removed: removed.map((r) => ({ ...r, a: round(r.a), b: round(r.b) })), retakes };
}

function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: Range[] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function subtract(base: Range[], holes: Range[]): Range[] {
  let out = base.map((r) => [...r] as Range);
  for (const [ha, hb] of mergeRanges(holes)) {
    out = out.flatMap(([a, b]): Range[] => {
      if (hb <= a || ha >= b) return [[a, b]];
      return [...(ha > a ? [[a, ha] as Range] : []), ...(hb < b ? [[hb, b] as Range] : [])];
    });
  }
  return out;
}

/** Trims each kept range, adds micro-fades at the edges and concatenates. */
function render(source: string, keep: Range[], out: string) {
  const hasVideo = sh("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=index", "-of", "csv=p=0", source]).trim() !== "";
  const parts: string[] = [];
  const labels: string[] = [];
  keep.forEach(([a, b], i) => {
    const len = b - a;
    if (hasVideo) parts.push(`[0:v]trim=${a}:${b},setpts=PTS-STARTPTS[v${i}]`);
    parts.push(`[0:a]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:d=${FADE_IN},afade=t=out:st=${Math.max(0, len - FADE_OUT).toFixed(3)}:d=${FADE_OUT}[a${i}]`);
    labels.push(hasVideo ? `[v${i}][a${i}]` : `[a${i}]`);
  });
  parts.push(`${labels.join("")}concat=n=${keep.length}:v=${hasVideo ? 1 : 0}:a=1${hasVideo ? "[v][a]" : "[a]"}`);
  const graph = join(process.env.TMPDIR || "/tmp", `edit-graph-${process.pid}.txt`);
  writeFileSync(graph, parts.join(";\n"));
  sh("ffmpeg", ["-v", "error", "-y", "-i", source, "-/filter_complex", graph, ...(hasVideo ? ["-map", "[v]"] : []), "-map", "[a]", ...(hasVideo ? ["-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-pix_fmt", "yuv420p"] : []), "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out]);
}

/** Longest-common-subsequence diff of two word lists. */
export function diffWords(expected: string[], got: string[]) {
  const n = expected.length;
  const m = got.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1)
    for (let j = m - 1; j >= 0; j -= 1)
      dp[i][j] = expected[i] === got[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const missing: number[] = [];
  const extra: number[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (expected[i] === got[j]) (i += 1), (j += 1);
    else if (dp[i + 1][j] >= dp[i][j + 1]) missing.push(i++);
    else extra.push(j++);
  }
  while (i < n) missing.push(i++);
  while (j < m) extra.push(j++);
  return { matched: dp[0][0], missing, extra };
}

/** 1 minus the edit distance over the longer length (1 = same word). */
export function similarity(x: string, y: string) {
  if (!x.length || !y.length) return 0;
  const row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= y.length; j += 1) {
      const next = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = next;
    }
  }
  return 1 - row[y.length] / Math.max(x.length, y.length);
}

/**
 * Sorts each word the re-transcript lost into a clip or a mishearing.
 * - `edge`: the first or last kept word of a range, the only words a cut can
 *   clip (this includes the very start and end of the output).
 * - `heardAs`: an unmatched output word near the same spot that is plausibly
 *   the same word misheard ("Umma"/"Amma"). Each extra excuses one word. At a
 *   cut edge it must be close in spelling and length, so a clipped fragment
 *   ("ma" for "Amma") is not excused; elsewhere any nearby word counts.
 */
export function classifyMissing(expected: Word[], keep: Range[], outWords: Word[], d: { missing: number[]; extra: number[] }) {
  const edges = new Set<number>();
  for (const [a, b] of keep) {
    const inRange = expected.map((w, i) => (w.s >= a && w.e <= b ? i : -1)).filter((i) => i >= 0);
    if (inRange.length) edges.add(inRange[0]).add(inRange[inRange.length - 1]);
  }
  const outTime = (sourceT: number) => {
    let t = 0;
    for (const [a, b] of keep) {
      if (sourceT <= b) return t + Math.max(0, sourceT - a);
      t += b - a;
    }
    return t;
  };
  const free = new Set(d.extra);
  return d.missing.map((k) => {
    const w = expected[k];
    const at = outTime(w.s);
    const edge = edges.has(k);
    const target = norm(w.w);
    const pick = [...free].find((j) => {
      const x = outWords[j];
      if (Math.abs(x.s - at) > 0.5) return false;
      if (!edge) return true;
      const heard = norm(x.w);
      return similarity(target, heard) >= 0.5 && heard.length / Math.max(1, target.length) >= 0.6;
    });
    if (pick !== undefined) free.delete(pick);
    return { word: w.w, source: w.s, output: round(at), edge, heardAs: pick !== undefined ? outWords[pick].w : null };
  });
}

/** Where each kept range starts in the output timeline. */
const joinTimes = (keep: Range[]) => {
  const out: { at: number; source: number }[] = [];
  let t = 0;
  keep.forEach(([a, b], i) => {
    if (i) out.push({ at: round(t), source: a });
    t += b - a;
  });
  return out;
};

/** Quiet stretches (ffmpeg silencedetect) as [start, end] in seconds. */
function silences(media: string, noiseDb = -35, minDur = 0.2): Range[] {
  const r = spawnSync("ffmpeg", ["-v", "info", "-i", media, "-vn", "-af", `silencedetect=noise=${noiseDb}dB:d=${minDur}`, "-f", "null", "-"], { maxBuffer: 1 << 26 });
  const log = r.stderr.toString();
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((x) => Number(x[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((x) => Number(x[1]));
  return starts.map((s, i) => [s, ends[i] ?? Infinity] as Range);
}

/**
 * The proof. Every source word inside a kept range must come back from a
 * fresh transcript of the output (spelling aside); a word cut in half or a
 * clip starting mid-sentence shows up as a missing word next to a join.
 * Words that straddle a cut are flagged directly. Joins silent for longer
 * than the pause threshold (--min) are flagged as dead air.
 */
function validate(ws: string) {
  const src = readJson<{ file: string }>(join(ws, "source.json"));
  const words = readJson<Word[]>(join(ws, "words.json"));
  const p = readJson<Plan>(join(ws, "plan.json"));
  const out = join(ws, "clean.mp4");
  const outWords = transcribe(out, 1);
  writeJson(join(ws, "out-words.json"), outWords);

  const inside = (w: Word) => p.keep.some(([a, b]) => w.s >= a && w.e <= b);
  const straddling = words.filter((w) => !inside(w) && p.keep.some(([a, b]) => w.e > a && w.s < b));
  const expectedWords = words.filter(inside);
  const d = diffWords(expectedWords.map((w) => norm(w.w)), outWords.map((w) => norm(w.w)));

  const joins = joinTimes(p.keep);
  const missing = classifyMissing(expectedWords, p.keep, outWords, d);
  // A join silent for longer than the pause threshold means a pause survived.
  const maxQuiet = Number(readJson<{ min?: number }>(join(ws, "source.json")).min ?? 0.6);
  const quiet = silences(out, -40, 0.05);
  const deadAir = joins
    .map((j) => {
      const s = quiet.find(([a, b]) => a <= j.at + 0.02 && b >= j.at - 0.02);
      return s ? { at: j.at, silence: round(Math.min(s[1], 1e9) - s[0]) } : null;
    })
    .filter((x): x is { at: number; silence: number } => !!x && x.silence > maxQuiet);

  const before = p.duration;
  const after = duration(out);
  // A lost word at a cut edge fails the cut. A lost word mid-range is a
  // transcription disagreement, reported only, unless so many are lost that
  // the audio itself is suspect.
  const share = expectedWords.length ? d.matched / expectedWords.length : 0;
  const failures = [
    ...straddling.map((w) => `word cut in half at ${w.s}s: "${w.w}"`),
    ...missing.filter((m) => m.edge && !m.heardAs).map((m) => `"${m.word}" lost at a cut edge (output ${m.output}s, source ${m.source}s)`),
    ...deadAir.map((x) => `dead air at join ${x.at}s (${x.silence}s silent)`),
    ...(share < MIN_MATCH ? [`only ${Math.round(share * 100)}% of kept words came back (need ${MIN_MATCH * 100}%)`] : []),
  ];
  const report = {
    source: src.file,
    output: out,
    durationBefore: round(before),
    durationAfter: round(after),
    removedSeconds: round(before - after),
    cuts: joins.length,
    retakesFlagged: p.retakes.length,
    words: { expected: expectedWords.length, transcribed: outWords.length, matched: d.matched },
    missingWords: missing,
    extraWords: d.extra.map((k) => outWords[k].w),
    deadAirJoins: deadAir,
    failures,
    pass: failures.length === 0,
  };
  writeJson(join(ws, "report.json"), report);
  const md = [
    `# Cut report: ${basename(src.file)}`,
    "",
    `- ${report.pass ? "PASS" : `FAIL (${failures.length})`}`,
    `- ${report.durationBefore}s → ${report.durationAfter}s (${report.removedSeconds}s removed, ${report.cuts} cuts, ${report.retakesFlagged} retakes flagged)`,
    `- Words: ${d.matched} of ${expectedWords.length} expected came back (${outWords.length} transcribed)`,
    ...(failures.length ? ["", "## Failures", ...failures.map((f) => `- ${f}`)] : []),
    ...(missing.length ? ["", "## Missing words", ...missing.map((m) => `- "${m.word}" at ${m.output}s${m.heardAs ? `, heard as "${m.heardAs}"` : ""}${m.edge ? " (cut edge)" : ""}`)] : []),
    ...(p.retakes.length ? ["", "## Retakes", ...p.retakes.map((r) => `- "${r.text}" at ${r.first}s, again at ${r.again}s`)] : []),
  ].join("\n");
  writeFileSync(join(ws, "report.md"), md + "\n");
  return report;
}

function main() {
  const [cmd, target, ...rest] = process.argv.slice(2);
  const flag = (name: string) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  if (!cmd || !target) {
    console.log("usage: bun videos/edit/edit.ts run <video> [--ws dir] [--min 0.6] [--keep 0.25] [--drop-retakes]\n       bun videos/edit/edit.ts transcribe|plan|render|validate <ws>");
    process.exit(2);
  }
  const opts = { min: Number(flag("min") ?? 0.6), keep: Number(flag("keep") ?? 0.25), dropRetakes: rest.includes("--drop-retakes") };
  const ws = cmd === "run" ? resolve(flag("ws") ?? join("videos/edit/work", basename(target).replace(/\.[^.]+$/, ""))) : resolve(target);
  mkdirSync(ws, { recursive: true });
  const steps = cmd === "run" ? ["transcribe", "plan", "render", "validate"] : [cmd];
  if (cmd === "run") writeJson(join(ws, "source.json"), { file: resolve(target), ...opts });
  const src = () => readJson<{ file: string }>(join(ws, "source.json")).file;
  for (const step of steps) {
    if (step === "transcribe") {
      const words = transcribe(src());
      writeJson(join(ws, "words.json"), words);
      console.log(`transcribe: ${words.length} words`);
    } else if (step === "plan") {
      const overridesFile = join(ws, "overrides.json");
      const overrides = existsSync(overridesFile) ? readJson<{ drop?: Range[]; keep?: Range[] }>(overridesFile) : {};
      const p = plan(readJson<Word[]>(join(ws, "words.json")), duration(src()), { ...opts, overrides });
      writeJson(join(ws, "plan.json"), p);
      console.log(`plan: keep ${p.keep.length} ranges, ${p.removed.length} removals, ${p.retakes.length} retakes flagged`);
    } else if (step === "render") {
      render(src(), readJson<Plan>(join(ws, "plan.json")).keep, join(ws, "clean.mp4"));
      console.log(`render: ${join(ws, "clean.mp4")}`);
    } else if (step === "validate") {
      const r = validate(ws);
      console.log(readFileSync(join(ws, "report.md"), "utf8"));
      if (!r.pass) process.exitCode = 1;
    } else throw new Error(`unknown step ${step}`);
  }
}

if (import.meta.main) main();
export { plan, mergeRanges, subtract, joinTimes };
