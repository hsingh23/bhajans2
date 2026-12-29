
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { getJson, setJson } from "./util";
import { loadFirebase, loadFirebaseWhenIdle } from "./loadFirebase";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { RequireAuth } from "./util";
import Search from "./Search";
import { lazyPage } from "./lazyPage";
import Icon from "./Icon";
import { setUserState, track } from "./analytics";
import Footer from "./Footer";
import { applyRemotePrefs } from "./prefs";
import { songNameFromKey, songViewKey } from "./songViews";

const Profile = lazyPage(() => import("./Profile"));
const RenderPage = lazyPage(() => import("./RenderPage"), { mui: true });
const Pay = lazyPage(() => import("./Pay"), { mui: true });

const getShow2025Param = (search) => {
  const value = new URLSearchParams(search).get("2025");
  if (value === "1") return true;
  if (value === "0") return false;
  return null;
};

const shouldShow2025 = () => true;

// Favorites that never reached the account (added signed out or offline); sent at the next sign-in.
const UNSAVED_KEY = "unsavedFavorites";
const markUnsaved = (name, unsaved) => {
  const others = (getJson(UNSAVED_KEY) || []).filter((other) => other !== name);
  setJson(UNSAVED_KEY, unsaved ? [...others, name] : others);
};

const saveFavorite = (name) =>
  loadFirebase()
    .then(async ({ auth, setRefOnce }) => {
      const uid = auth?.currentUser?.uid;
      if (!uid) return;
      await setRefOnce(`favorites/${uid}/${songViewKey(name)}`, "1");
      markUnsaved(name, false);
    })
    .catch((error) => console.warn("Could not save favorite:", error));

const App = () => {
  const [favorites, setFavorites] = useState(() => getJson("favorites") || {});
  const [allBhajans, setAllBhajans] = useState([]);
  const [show2025, setShow2025] = useState(shouldShow2025);
  const location = useLocation();

  useEffect(() => {
    setJson("favorites", favorites);
  }, [favorites]);

  useEffect(() => {
    const handleUser = async (user, checkRefOnce) => {
      if (!user) return;
      // Musician mode and song-page settings follow the reader across devices.
      checkRefOnce(`prefs/${user.uid}`).then(applyRemotePrefs).catch(console.error);
      (getJson(UNSAVED_KEY) || []).forEach(saveFavorite);
      const saved = await checkRefOnce(`favorites/${user.uid}`);
      const remoteFavorites = Object.fromEntries(
        Object.entries(saved || {}).map(([key, value]) => [songNameFromKey(key), value]),
      );
      setFavorites((prev) => {
        // Note: This simple merge doesn't fully solve distributed deletions (requires tombstones),
        // but it picks up remote additions/updates.
        const merged = Object.assign({}, prev, remoteFavorites);
        setJson("favorites", merged);
        return merged;
      });
    };

    const indexLoaded = window
      .fetch("/bhajan-index2.json")
      .then((data) => data.json())
      .then((fetchedBhajans) => {
        const sorted = [...fetchedBhajans].sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
        window.fetchedBhajans = sorted;
        setAllBhajans(sorted);
      })
      .catch((error) => console.error("Could not load the bhajan index:", error));

    // Subscribe to auth state changes to sync favorites on every login.
    // Firebase loads once the list is up, so it doesn't delay the first screen.
    let cancelled = false;
    let unsubscribe = () => {};
    // Firebase waits for the index, so the two don't share bandwidth on a slow phone.
    indexLoaded.then(() => loadFirebaseWhenIdle()).then(({ auth, checkRefOnce }) => {
      if (cancelled) return;
      unsubscribe = auth.onAuthStateChanged((user) => {
        // GA4 splits signed-in and signed-out visitors on this; the subscription
        // part is refreshed again once syncUserData has read paid/{uid}.
        setUserState({ uid: user?.uid, expiresOn: user ? localStorage.expiresOn : undefined });
        if (user) {
          handleUser(user, checkRefOnce);
          import("./notifications").then(({ refreshNotificationToken }) => refreshNotificationToken(user.uid));
        }
      });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const paramValue = getShow2025Param(location.search);
    if (paramValue === null) return;
    localStorage.setItem("show2025", paramValue ? "1" : "0");
    // Use setTimeout to avoid cascading render lint error
    setTimeout(() => setShow2025(paramValue), 0);
  }, [location.search]);

  const bhajans = useMemo(() => {
    if (show2025) {
      return allBhajans;
    }

    return allBhajans
      .map((bhajan) => {
        if (!bhajan?.l?.length) return bhajan;
        const filteredLocations = bhajan.l.filter((loc) => !loc.startsWith("2025-"));
        if (filteredLocations.length === 0) {
          return null;
        }
        if (filteredLocations.length === bhajan.l.length) {
          return bhajan;
        }
        return { ...bhajan, l: filteredLocations };
      })
      .filter(Boolean);
  }, [allBhajans, show2025]);

  const addFavorite = useCallback((name) => {
    track("add_to_favorites", { bhajan_name: name });
    setFavorites((prev) => Object.assign({ [name]: 1 }, prev));
    markUnsaved(name, true);
    saveFavorite(name);
  }, []);

  const removeFavorite = useCallback((name) => {
    track("remove_from_favorites", { bhajan_name: name });
    markUnsaved(name, false);
    setFavorites((prev) => {
      const updated = { ...prev };
      delete updated[name];
      loadFirebase().then(({ auth, removeRefOnce }) => {
        const uid = auth?.currentUser?.uid;
        if (uid) removeRefOnce(`favorites/${uid}/${songViewKey(name)}`);
      });
      return updated;
    });
  }, []);

  const renderFavorite = useCallback((name, activeClassName, inactiveClassName) => {
    return favorites[name] ? (
      <button
        className={`${activeClassName || "button button-3d button-circle button-jumbo"} favorite-button is-favorite`}
        onClick={() => removeFavorite(name)}
        aria-label='unlike'
        aria-pressed='true'
        type='button'>
        <Icon name='heart' />
      </button>
    ) : (
      <button
        className={`${inactiveClassName || "button button-3d button-circle button-jumbo"} favorite-button`}
        onClick={() => addFavorite(name)}
        aria-label='like'
        aria-pressed='false'
        type='button'>
        <Icon name='heart' filled={false} />
      </button>
    );
  }, [favorites, addFavorite, removeFavorite]);

  const propsData = useMemo(() => ({
    favorites,
    bhajans,
    addFavorite,
    removeFavorite,
    renderFavorite,
  }), [favorites, bhajans, addFavorite, removeFavorite, renderFavorite]);

  return (
    <>
      <Routes>
        <Route path='/' element={<Search path='/' {...propsData} />} />
        <Route path='/pay' element={<Pay />} />
        <Route path='/profile' element={<RequireAuth><Profile /></RequireAuth>} />
        <Route path='/my-favorites' element={<Search path='/my-favorites' {...propsData} />} />
        <Route
          path='/pdf/:location/:id/:name'
          element={<RequireAuth><RenderPage key={location.pathname} {...propsData} /></RequireAuth>}
        />
        <Route path='*' element={<Navigate to='/' />} />
      </Routes>
      <Footer />
    </>
  );
};

export default App;
