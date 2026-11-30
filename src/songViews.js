// @ts-nocheck
// Counts a "view" when a song's lyrics or sheet music stays open for 30 seconds
// of visible time, at songViews/<uid>/<song key>. The campaign emails
// (functions/src/campaigns.js) use the most-viewed songs when someone has no
// favorites. database.rules.json lets each account add exactly 1 to its own counts.

import { useEffect } from "react";
import { loadFirebase } from "./loadFirebase";

export const VIEW_AFTER_MS = 30 * 1000;

// Songs are keyed by name, like favorites: the numeric id in viewer URLs is a
// position in the sorted index and shifts when songs are added. Firebase keys
// can't hold . # $ [ ] /, so those (and %) are percent-encoded; decodeURIComponent
// turns a key back into the name.
const UNSAFE_KEY_CHARS = /[.#$[\]/%]/g;
export const songViewKey = (name) =>
  String(name).replace(UNSAFE_KEY_CHARS, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);

/**
 * Calls `callback` once the page has been visible for `ms` in total. Time with
 * the tab hidden doesn't count. Returns a function that cancels it.
 */
export function afterVisibleTime(callback, ms = VIEW_AFTER_MS, doc = document) {
  let left = ms;
  let startedAt = 0;
  let timer = null;
  let finished = false;
  const pause = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    left -= Date.now() - startedAt;
  };
  const start = () => {
    if (finished || timer || doc.visibilityState === "hidden") return;
    startedAt = Date.now();
    timer = setTimeout(() => {
      timer = null;
      stop();
      callback();
    }, Math.max(0, left));
  };
  const onVisibility = () => (doc.visibilityState === "hidden" ? pause() : start());
  const stop = () => {
    finished = true;
    pause();
    doc.removeEventListener("visibilitychange", onVisibility);
  };
  doc.addEventListener("visibilitychange", onVisibility);
  start();
  return stop;
}

/** Adds one view of `name` for the signed-in account. Signed out: nothing. */
export async function recordSongView(name, load = loadFirebase) {
  const [{ auth, db }, { ref, set, increment }] = await Promise.all([load(), import("firebase/database")]);
  const uid = auth?.currentUser?.uid;
  if (!uid || !name) return false;
  await set(ref(db, `songViews/${uid}/${songViewKey(name)}`), increment(1));
  return true;
}

/**
 * Counts one view per song opened, after 30 s of visible time. Keyed to the
 * song, so turning pages or switching to its sheet music doesn't restart it.
 */
export function useSongView(name, record = recordSongView) {
  useEffect(() => {
    if (!name) return undefined;
    return afterVisibleTime(() => {
      record(name).catch((error) => console.warn("Could not record song view", error));
    });
  }, [name, record]);
}
