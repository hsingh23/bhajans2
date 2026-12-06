// bun test videos/edit
import { expect, test } from "bun:test";
import { diffWords, joinTimes, mergeRanges, plan, subtract } from "./edit";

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
