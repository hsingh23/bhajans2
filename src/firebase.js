// @ts-nocheck
import { initializeApp } from "firebase/app";
import { setUserState } from "./analytics";
import { ACCESS_EVENT } from "./renewal";
import {
  getDatabase,
  ref,
  get,
  set,
  remove,
} from "firebase/database";
import {
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  onAuthStateChanged,
} from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";

// this is the perfect place to use mobx or redux to observe an object or dispatch an update event

const {
  firebaseApp,
  db,
  checkRefOnce,
  setRefOnce,
  whenUser,
  removeRefOnce,
  auth,

  goOnline,
  goOffline,
  getUserByEmail,
  firebaseShim,
  syncUserData,
  THREE_MONTHS_MS,
} = (() => {
  const config = {
    apiKey: "AIzaSyB9MVmCPLBachZm1Yfc3r1IaguL6Ps2NdM",
    authDomain: "bhajans-588f5.firebaseapp.com",
    databaseURL: "https://bhajans-588f5.firebaseio.com",
    projectId: "bhajans-588f5",
    storageBucket: "bhajans-588f5.appspot.com",
    messagingSenderId: "20248152848",
    appId: "1:20248152848:web:3975f2a0d9279841b8b395",
  };

  const doNothing = () => {};

  // Initialize Firebase (modular)
  const firebaseApp = initializeApp(config);
  const db = getDatabase(firebaseApp); // Realtime Database
  var history = [];
  window.dbHistory = history;
  var startTime = +new Date();

  // don't worry about going online and offline right now
  const goOffline = () => {
    // history.push(["off", +new Date() - startTime]);
    // !initialWait && dbGoOffline(db);
    // console.log("off", history);
  };

  const goOnline = () => {
    // history.push(["on", +new Date() - startTime]);
    // !initialWait && dbGoOnline(db);
    // console.log("on", history);
  };

  if (!window.localStorage.admin) {
    setTimeout(() => {
      // initialWait = false;
      history.push(["initialWaitOver", +new Date() - startTime]);
      if (!window.localStorage.admin) goOffline();
    }, 15 * 1000);
  }

  // Sign-in is by email link or password only, so no popup/redirect resolver:
  // that skips Google's auth iframe and gapi script on every page load.
  const auth = initializeAuth(firebaseApp, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  });
  // window.firebase shim defined later for dev debugging

  // const doOnce = async function(firebasePromiseCallback) {
  //   return new Promise(async function(resolve, reject) {
  //     goOnline();
  //     await firebasePromiseCallback();
  //     goOffline();
  //   });
  // };

  const checkRefOnce = (refPath, { timeoutMs = 5000, fallback = null } = {}) => {
    return new Promise(function (resolve, reject) {
      const timer = setTimeout(() => {
        goOffline();
        resolve(fallback);
      }, timeoutMs);

      goOnline();
      get(ref(db, refPath))
        .then(function (snapshot) {
          clearTimeout(timer);
          goOffline();
          resolve(snapshot.val());
        })
        .catch((err) => {
          clearTimeout(timer);
          goOffline();
          reject(err);
        });
    });
  };

  const setRefOnce = (refPath, value) => {
    return new Promise((resolve) => {
      goOnline();
      set(ref(db, refPath), value).then(() => {
        goOffline();
        resolve();
      });
    });
  };

  const removeRefOnce = (refPath) => {
    return new Promise((resolve) => {
      goOnline();
      remove(ref(db, refPath)).then(() => {
        goOffline();
        resolve();
      });
    });
  };

  const whenUser = (timeout = 5000) => {
    // TODO: find out if db needs to be online to get user
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    return new Promise((resolve, reject) => {
      const unsub = onAuthStateChanged(auth, (user) => {
        if (user) {
          if (timerId) clearTimeout(timerId);
          unsub && unsub();
          resolve(user);
        }
      });

      const timerId = timeout
        ? setTimeout(function () {
            unsub && unsub();
            reject("Timeout");
          }, timeout)
        : null;
    });
  };

  // Three months in milliseconds for offline grace period
  const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;
  const TIMED_OUT = Symbol("timed out");

  // A timed-out read says nothing about the account, so it must not look like "no record".
  const readOrThrow = (refPath) =>
    checkRefOnce(refPath, { fallback: TIMED_OUT }).then((val) => {
      if (val === TIMED_OUT) throw new Error(`Timed out reading ${refPath}`);
      return val;
    });

  /** `expiresOn` is null when the account has no subscription, undefined when it could not be read. */
  const syncUserData = (forceUser) => {
    const userToSync = forceUser || auth.currentUser;
    if (!userToSync) return Promise.resolve(null);

    const presenterPromise = readOrThrow(`satsang/${userToSync.uid}`).then((val) => {
      if (val) localStorage.presenter = true;
      else delete localStorage.presenter;
      return val;
    }).catch(console.error);

    const paidPromise = readOrThrow(`paid/${userToSync.uid}/expiresOn`).then((val) => {
      const now = Date.now();
      if (val) {
        localStorage.expiresOn = val;
        // Calculate offline grace period: 3 months OR until subscription expires, whichever is sooner
        const threeMonthsFromLastOnline = now + THREE_MONTHS_MS;
        const offlineValidUntil = Math.min(threeMonthsFromLastOnline, +val);
        localStorage.offlineValidUntil = offlineValidUntil;
      } else {
        delete localStorage.expiresOn;
        delete localStorage.offlineValidUntil;
      }
      localStorage.lastOnline = now;
      setUserState({ uid: userToSync.uid, expiresOn: val });
      window.dispatchEvent(new Event(ACCESS_EVENT));
      return val;
    }).catch((err) => {
      console.warn("Failed to sync user data, likely offline:", err);
      return localStorage.expiresOn;
    });

    return Promise.all([presenterPromise, paidPromise]).then(([presenter, expiresOn]) => ({
      presenter,
      expiresOn
    }));
  };

  whenUser().then(() => {
    syncUserData();
    window.addEventListener('online', () => syncUserData());
  }, doNothing);


  // functions
  const functions = getFunctions(firebaseApp, "us-central1");
  const getUserByEmail = httpsCallable(functions, "getUserByEmail");

  // Minimal shim for dev debugging (kept for compatibility)
  const firebaseShim = {
    app: firebaseApp,
    auth,
    db,
  };
  if (typeof window !== "undefined" && window.location.host.includes("localhost")) {
    window.firebase = firebaseShim;
  }

  return {
    firebaseApp,
    db,
    checkRefOnce,
    setRefOnce,
    whenUser,
    removeRefOnce,
    auth,

    goOnline,
    goOffline,
    getUserByEmail,
    firebaseShim,
    syncUserData,
    THREE_MONTHS_MS,
  };
})();

export {
  firebaseApp,
  db,
  checkRefOnce,
  setRefOnce,
  whenUser,
  removeRefOnce,
  auth,
  firebaseShim as firebase,

  goOffline,
  goOnline,
  getUserByEmail,
  syncUserData,
  THREE_MONTHS_MS,
};

// Branded sign-in / password reset email (functions/src/index.js sendAuthEmail).
export const sendBrandedAuthEmail = httpsCallable(getFunctions(firebaseApp, "us-central1"), "sendAuthEmail", { timeout: 20000 });
export const updateUserAccess = httpsCallable(getFunctions(firebaseApp, "us-central1"), "updateUserAccess");

export const getSalesDashboard = httpsCallable(getFunctions(firebaseApp, "us-central1"), "getSalesDashboard", { timeout: 120000 });
