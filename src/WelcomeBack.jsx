// @ts-nocheck
import React, { useEffect, useState } from "react";
import { loadFirebase } from "./loadFirebase";
import { getJson } from "./util";
import { pickWelcomeSongs } from "./lapsedSongs";

// /pay is a top-level route (index.jsx), outside App, so it loads the index
// itself; the service worker and HTTP cache usually have it already.
const loadIndex = () =>
  window.fetchedBhajans?.length
    ? Promise.resolve(window.fetchedBhajans)
    : fetch("/bhajan-index2.json").then((response) => response.json());

const localFavorites = () => {
  try {
    return getJson("favorites") || {};
  } catch {
    return {};
  }
};

/**
 * "Welcome back" with the 3 songs a lapsed member sang, shown on /pay above the
 * plans. Titles only: an expired account can't open lyrics, so links would
 * bounce straight back here. Reads only this account's own favorites and
 * songViews rows.
 */
const WelcomeBack = ({ uid, name, load = loadFirebase, index = loadIndex }) => {
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    const own = (path) =>
      load()
        .then(({ checkRefOnce }) => checkRefOnce(path))
        .catch((error) => {
          console.warn(`Could not load ${path.split("/")[0]}`, error);
          return null;
        });
    // One read at a time: checkRefOnce takes the database offline when each
    // read finishes, which would cut off a second read still in flight.
    (async () => {
      const bhajans = index().catch(() => []);
      const views = await own(`songViews/${uid}`);
      const remoteFavorites = await own(`favorites/${uid}`);
      const list = await bhajans;
      if (cancelled) return;
      setData({ views: views || {}, favorites: { ...localFavorites(), ...(remoteFavorites || {}) }, bhajans: list || [] });
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, load, index]);

  if (!data) return null;
  const { source, songs } = pickWelcomeSongs(data);
  if (!songs.length) return null;

  return (
    <section className='welcome-back' aria-labelledby='welcome-back-title'>
      <h2 id='welcome-back-title'>Welcome back{name ? `, ${name}` : ""}</h2>
      <p>{source === "favorites" ? "Your favorites are still here:" : "The bhajans you sang most are still here:"}</p>
      <ul>
        {songs.map((song) => (
          <li key={song.name}>{song.title}</li>
        ))}
      </ul>
      <p>Renew below to sing them again.</p>
    </section>
  );
};

export default WelcomeBack;
