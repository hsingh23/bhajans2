// @ts-nocheck
import React, { useEffect, useState } from "react";
import { loadFirebase } from "./loadFirebase";
import { pickWelcomeSongs } from "./lapsedSongs";

/**
 * "Welcome back" with the 3 songs a lapsed member sang, shown on /pay above the
 * plans. Titles only: an expired account can't open lyrics, so links would
 * bounce straight back here.
 */
const WelcomeBack = ({ uid, name, favorites, bhajans, load = loadFirebase }) => {
  const [views, setViews] = useState(null);

  // Always read the account's own view counts: they order the favorites, and
  // stand in when none of the favorites is still in the index.
  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    load()
      .then(({ checkRefOnce }) => checkRefOnce(`songViews/${uid}`))
      .then((value) => !cancelled && setViews(value || {}))
      .catch((error) => {
        console.warn("Could not load song views", error);
        if (!cancelled) setViews({});
      });
    return () => {
      cancelled = true;
    };
  }, [uid, load]);

  if (views === null) return null;
  const { source, songs } = pickWelcomeSongs({ favorites, views, bhajans });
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
