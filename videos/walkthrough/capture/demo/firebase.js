// @ts-nocheck
// Capture-only stand-in for src/firebase.js (see ../vite.capture.config.js).
// The walkthrough recordings show a signed-in paid member without touching
// production Firebase: no real account, no network, no emails sent.
// localStorage.demoSignedOut = "1" starts the session signed out (login scenes).

export const DEMO_USER = {
  uid: "demo-user",
  email: "demo@example.com",
  displayName: "Demo Singer",
  emailVerified: true,
};
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
export const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;

const listeners = new Set();
const notify = () => listeners.forEach((cb) => setTimeout(() => cb(auth.currentUser), 0));

export const auth = {
  currentUser: localStorage.demoSignedOut === "1" ? null : DEMO_USER,
  onAuthStateChanged(cb) {
    listeners.add(cb);
    setTimeout(() => cb(auth.currentUser), 0);
    return () => listeners.delete(cb);
  },
  async signOut() {
    auth.currentUser = null;
    localStorage.demoSignedOut = "1";
    notify();
  },
  _signIn() {
    auth.currentUser = DEMO_USER;
    delete localStorage.demoSignedOut;
    notify();
    return { user: DEMO_USER };
  },
};

const expiresOn = () => Date.now() + YEAR_MS;
const demoData = (path) => {
  if (path.startsWith("paid/") && path.endsWith("/expiresOn")) return expiresOn();
  if (path.startsWith("paid/")) return { expiresOn: expiresOn() };
  if (path.startsWith("favorites/")) return JSON.parse(localStorage.favorites || "{}");
  return null;
};

export const checkRefOnce = async (path) => demoData(path);
export const setRefOnce = async () => {};
export const removeRefOnce = async () => {};
export const whenUser = async () => auth.currentUser;
export const goOnline = () => {};
export const goOffline = () => {};
export const getUserByEmail = async () => ({ data: null });
export const syncUserData = async () => {
  const value = expiresOn();
  localStorage.expiresOn = value;
  localStorage.offlineValidUntil = value;
  localStorage.lastOnline = Date.now();
  return { presenter: null, expiresOn: value };
};
export const firebaseApp = {};
export const db = {};
export const firebase = { app: firebaseApp, auth, db };
// Resolves after a short pause so the "sending" spinner is visible on camera.
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const sendBrandedAuthEmail = async () => {
  await pause(700);
  return { data: { sent: true } };
};
export const updateUserAccess = async () => ({ data: null });
export const getSalesDashboard = async () => ({ data: null });
