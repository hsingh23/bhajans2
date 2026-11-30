// Timeline helpers: place beats on the voiceover's word timings, and map
// captured clip events (taps, drags, marks) into composition time.
//
// Everything is in seconds. Beats anchor to words in src/captions.json so a
// re-generated voiceover re-times the whole edit; with no captions yet
// (silent drafts) beats fall back to their `at` seconds.
import { Easing, interpolate } from "remotion";
import type { Caption } from "@remotion/captions";
import footageIndex from "../../public/footage/index.json";

export const FPS = 30;
export const sec = (s: number) => Math.round(s * FPS);
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// ---------------------------------------------------------------- footage
export type ClipEvent = {
  type: string; // tap | drag | scroll | swipe | pinch | type
  t: number;
  tEnd?: number;
  x?: number;
  y?: number;
  label?: string;
  text?: string;
  path?: { x: number; y: number; t: number }[];
  frames?: { pts: { x: number; y: number }[]; t: number }[];
};
export type Clip = {
  name: string;
  src: string;
  duration: number;
  scale: number;
  viewport: [number, number];
  events: ClipEvent[];
  marks: Record<string, number>;
};
export const footage = footageIndex as unknown as Record<string, Clip>;
export const hasClip = (name?: string) => !!name && name in footage;

/** Clip time for a source position given as seconds or a capture mark name. */
export const clipTime = (clip: string, from: number | string = 0) => {
  if (typeof from === "number") return from;
  const m = footage[clip]?.marks?.[from] ?? (from === "start" ? 0 : undefined);
  if (m === undefined) throw new Error(`clip ${clip} has no mark "${from}"`);
  return m;
};

/** Taps that are on screen while a beat shows [from, from + dur*rate) of a clip, in beat seconds. */
export const tapsIn = (clip: string, from: number, dur: number, rate = 1) =>
  (footage[clip]?.events ?? [])
    .filter((e) => e.type === "tap" && e.t >= from && e.t < from + dur * rate)
    .map((e) => ({ ...e, at: (e.t - from) / rate }));

// ---------------------------------------------------------------- captions
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9$%.']/g, "").replace(/\.$/, "");

/** Start (s) of the nth occurrence of a phrase in the captions, or undefined. */
export const wordAt = (captions: Caption[], phrase: string, nth = 0) => {
  const want = phrase.split(/\s+/).map(norm).filter(Boolean);
  let hits = 0;
  for (let i = 0; i + want.length <= captions.length; i++) {
    if (want.every((w, j) => norm(captions[i + j].text) === w)) {
      if (hits++ === nth) return { start: captions[i].startMs / 1000, end: captions[i + want.length - 1].endMs / 1000 };
    }
  }
  return undefined;
};

/** Narration windows (s): runs of words separated by gaps shorter than `gap`. */
export const speechWindows = (captions: Caption[], gap = 0.6) => {
  const out: [number, number][] = [];
  for (const c of captions) {
    const a = c.startMs / 1000, b = c.endMs / 1000;
    const last = out[out.length - 1];
    if (last && a - last[1] < gap) last[1] = b;
    else out.push([a, b]);
  }
  return out;
};

export const voEnd = (captions: Caption[]) => (captions.length ? captions[captions.length - 1].endMs / 1000 : 0);

// ---------------------------------------------------------------- beats
/** `at`: start seconds, used when `word` is absent or not found (silent drafts). */
export type BeatSpec<X = object> = X & {
  id: string;
  word?: string; // phrase in the VO this beat starts on
  nth?: number;
  lead?: number; // start this many seconds before the word (default 0.12: cut lands just before the word)
  at?: number;
  clip?: string;
  from?: number | string; // clip seconds or a capture mark
  rate?: number;
};
export type Beat<X = object> = BeatSpec<X> & { start: number; end: number; dur: number; clipFrom: number };

export function layoutBeats<X>(specs: BeatSpec<X>[], captions: Caption[], total: number): Beat<X>[] {
  const starts = specs.map((b) => {
    const w = b.word ? wordAt(captions, b.word, b.nth ?? 0) : undefined;
    if (w) return Math.max(0, w.start - (b.lead ?? 0.12));
    if (b.at === undefined) throw new Error(`beat ${b.id}: word "${b.word}" not in captions and no 'at' fallback`);
    return b.at;
  });
  // The first beat always starts at 0 s: an opening with no picture reads as a glitch.
  if (starts.length) starts[0] = 0;
  return specs.map((b, i) => {
    const start = starts[i];
    const end = i + 1 < specs.length ? starts[i + 1] : total;
    if (end <= start) throw new Error(`beat ${b.id} has non-positive duration (${start}s -> ${end}s); check word order`);
    const clipFrom = b.clip && hasClip(b.clip) ? clipTime(b.clip, b.from ?? 0) : 0;
    return { ...b, start, end, dur: end - start, clipFrom };
  });
}

// ---------------------------------------------------------------- camera
/** Camera key: beat time t (s), zoom z, focus point (x, y) in app CSS px. */
export type CamKey = { t: number; z: number; x: number; y: number };
const camEase = Easing.bezier(0.65, 0, 0.35, 1);
export function cameraAt(keys: CamKey[] | undefined, t: number, viewport: [number, number] = [390, 844]) {
  if (!keys?.length) return { z: 1, x: viewport[0] / 2, y: viewport[1] / 2 };
  const i = keys.findIndex((k) => k.t > t);
  if (i === -1) return keys[keys.length - 1];
  if (i === 0) return keys[0];
  const a = keys[i - 1], b = keys[i];
  const o = { ...clamp, easing: camEase };
  return {
    z: interpolate(t, [a.t, b.t], [a.z, b.z], o),
    x: interpolate(t, [a.t, b.t], [a.x, b.x], o),
    y: interpolate(t, [a.t, b.t], [a.y, b.y], o),
  };
}
