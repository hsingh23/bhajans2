// @ts-nocheck
// When to nudge a member to renew before their access ends (RenewBanner.jsx).
// Payment stays manual (ADR 005): the banner only links to /pay.

const DAY = 86400000;
export const RENEW_WINDOW_DAYS = 30;
export const DISMISS_DAYS = 7;
const DISMISS_KEY = "renewBannerDismissedAt";
// syncUserData (firebase.js) fires this after it writes localStorage.expiresOn,
// so a banner already on screen picks up the fresh date.
export const ACCESS_EVENT = "swa:access";

/**
 * True for a signed-in member whose access ends within the next 30 days and
 * who hasn't dismissed the banner in the last 7 days. Lapsed accounts are left
 * to the existing expiry flow.
 */
export function renewBannerDue({ uid, expiresOn, dismissedAt, now = Date.now() }) {
  if (!uid) return false;
  const ends = Number(expiresOn);
  if (!Number.isFinite(ends) || ends <= now || ends - now > RENEW_WINDOW_DAYS * DAY) return false;
  const dismissed = Number(dismissedAt);
  return !(Number.isFinite(dismissed) && now - dismissed < DISMISS_DAYS * DAY);
}

const read = (storage, key) => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

// Some browsers throw on any localStorage access when site data is blocked.
const localStore = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Reads the banner inputs from localStorage (set by Login.jsx and syncUserData). */
export const renewBannerState = (storage = localStore(), now = Date.now()) => {
  if (!storage) return { due: false, expiresOn: NaN };
  const expiresOn = read(storage, "expiresOn");
  return {
    due: renewBannerDue({ uid: read(storage, "uid"), expiresOn, dismissedAt: read(storage, DISMISS_KEY), now }),
    expiresOn: Number(expiresOn),
  };
};

export const dismissRenewBanner = (storage = localStore(), now = Date.now()) => {
  try {
    storage?.setItem(DISMISS_KEY, String(now));
  } catch {
    // Private mode: the banner just comes back next visit.
  }
};

export const accessEndDate = (ms) =>
  new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
