// bun test videos/edit
import { expect, test } from "bun:test";
import { classifyMissing, diffWords, joinTimes, mergeRanges, plan, similarity, subtract } from "./edit";

const w = (t: string, s: number, e: number) => ({ w: t, s, e });

test("long pauses shrink and speech keeps its padding", () => {
  const p = plan([w("hello", 1, 1.4), w("there", 3.4, 3.8)], 5);
  // lead-in, tail and the 2 s pause go; 0.25 s after "hello" and 0.125 s (half of --keep) before "there" stay
  expect(p.keep).toEqual([[0.88, 1.65], [3.275, 4.05]]);
  expect(p.removed.map((r) => r.why)).toEqual(["lead-in", "tail", "pause 2.00s"]);
});

test("short pauses are left alone", () => {
  expect(plan([w("a", 0.2, 0.4), w("b", 0.8, 1)], 1.3).keep).toEqual([[0.08, 1.25]]);
});

test("a false start is flagged, and dropped only on request", () => {
  const words = [w("so", 1, 1.2), w("today", 1.25, 1.6), w("we", 1.65, 1.8), w("so", 4, 4.2), w("today", 4.25, 4.6), w("we", 4.65, 4.8), w("sing", 4.85, 5.2)];
  const flagged = plan(words, 6);
  expect(flagged.retakes).toEqual([{ first: 1, again: 4, text: "so today we" }]);
  expect(flagged.keep.length).toBe(2);
  const dropped = plan(words, 6, { dropRetakes: true });
  expect(dropped.keep).toEqual([[3.88, 5.45]]);
});

test("overrides add and protect ranges", () => {
  const p = plan([w("a", 0, 1), w("b", 1.1, 2)], 2.25, { overrides: { drop: [[0.5, 0.8]] } });
  expect(p.keep).toEqual([[0, 0.5], [0.8, 2.25]]);
});

test("range helpers and join times", () => {
  expect(mergeRanges([[1, 3], [2, 4], [6, 7]])).toEqual([[1, 4], [6, 7]]);
  expect(subtract([[0, 10]], [[2, 3], [5, 6]])).toEqual([[0, 2], [3, 5], [6, 10]]);
  expect(joinTimes([[0, 2], [3, 5], [6, 10]])).toEqual([{ at: 2, source: 3 }, { at: 4, source: 6 }]);
});

test("the word diff finds a clipped word", () => {
  expect(diffWords(["so", "today", "we", "sing"], ["so", "we", "sing"])).toEqual({ matched: 3, missing: [1], extra: [] });
});

test("a clipped fragment at a cut edge is not excused as a spelling variant", () => {
  const expected = [w("Amma", 1, 1.4), w("sings", 1.5, 1.9), w("today", 3, 3.4)];
  const keep: [number, number][] = [[0.9, 2.1], [2.9, 3.6]];
  const out = [w("ma", 0.15, 0.3), w("sings", 0.35, 0.75), w("today", 1.32, 1.72)];
  const d = diffWords(["amma", "sings", "today"], ["ma", "sings", "today"]);
  const [lost] = classifyMissing(expected, keep, out, d);
  expect(lost).toMatchObject({ word: "Amma", edge: true, heardAs: null });
});

test("a misheard word mid-range is excused, and each extra excuses one word", () => {
  const expected = [w("so", 1, 1.2), w("Umma", 1.3, 1.7), w("the", 1.8, 1.9), w("end", 2, 2.3)];
  const out = [w("so", 0.1, 0.3), w("Amma", 0.4, 0.8), w("end", 1.1, 1.4)];
  const d = diffWords(["so", "umma", "the", "end"], ["so", "amma", "end"]);
  const result = classifyMissing(expected, [[0.9, 2.4]], out, d);
  expect(result).toEqual([
    { word: "Umma", source: 1.3, output: 0.4, edge: false, heardAs: "Amma" },
    { word: "the", source: 1.8, output: 0.9, edge: false, heardAs: null },
  ]);
  expect(similarity("umma", "amma")).toBe(0.75);
});
