// @ts-nocheck
// The songs a lapsed member sang, for the "Welcome back" block on /pay.
// Same choice as the win-back email (functions/src/campaigns.js resolveSongs):
// favorites first; with none, the most-viewed songs from songViews/<uid>.
// Ported rather than imported, so the client bundle doesn't pull in the email code.

// "manamohana krsna (hindi)" -> "Manamohana Krsna (Hindi)"
export const titleCase = (name) =>
  String(name || "").replace(/(^|[\s(-])([a-z])/g, (_, lead, ch) => lead + ch.toUpperCase());

// songViews keys are names with . # $ [ ] / % percent-encoded (songViews.js).
const decodeKey = (key) => {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
};

/** { "song name": count } from songViews/<uid>, decoded, positive counts only. */
const viewCounts = (views) => {
  const counts = new Map();
  for (const [key, count] of Object.entries(views || {})) {
    const n = Number(count);
    if (Number.isFinite(n) && n > 0) counts.set(decodeKey(key), n);
  }
  return counts;
};

/**
 * Up to `limit` songs still in the index: favorites (most-viewed first, then by
 * name), or with no favorites the most-viewed songs. `source` says which.
 */
export function pickWelcomeSongs({ favorites, views, bhajans = [], limit = 3 }) {
  const inIndex = new Set(bhajans.map((b) => b?.n).filter(Boolean));
  const counts = viewCounts(views);
  const byViews = (a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || a.localeCompare(b);
  const toSong = (name) => ({ name, title: titleCase(name) });

  const favs = Object.keys(favorites || {})
    .filter((name) => favorites[name] && inIndex.has(name))
    .sort(byViews);
  if (favs.length) return { source: "favorites", songs: favs.slice(0, limit).map(toSong) };

  const viewed = [...counts.keys()].filter((name) => inIndex.has(name)).sort(byViews);
  return { source: viewed.length ? "viewed" : "none", songs: viewed.slice(0, limit).map(toSong) };
}

/** Signed in, with an expiry date that has passed. */
export const isLapsed = ({ uid, expiresOn, now = Date.now() }) => {
  const ends = Number(expiresOn);
  return Boolean(uid) && Number.isFinite(ends) && ends > 0 && ends <= now;
};
