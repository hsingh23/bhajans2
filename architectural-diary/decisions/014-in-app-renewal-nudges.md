# 014 — In-app renewal nudges: renew banner and welcome-back songs

**Date:** 2026-12-06 · **Status:** active

## Context

Renewals of the prepaid 1/5/10-year plans are the only revenue, and payment is
manual by choice (ADR 005). Before this, the app said nothing until access had
already ended (a toast and a redirect to `/pay`), and the only warnings were the
7-day and 1-day email and push. Campaign email is blocked while SES production
access is denied, so the app itself is the one channel that always reaches a
member who still opens it.

## Decision

- **Renew banner on Search** (`RenewBanner.jsx`, `renewal.js`): a signed-in
  member whose `expiresOn` is in the next 30 days sees "Your access ends
  <date>. Renew", linking to `/pay`. Dismissing it stores
  `localStorage.renewBannerDismissedAt` and hides it for 7 days, per device.
  Already-lapsed accounts are left to the existing expiry flow.
- **The banner reacts to the account sync.** `localStorage.expiresOn` is
  written by `syncUserData` after Firebase loads at idle, so `syncUserData`
  now dispatches `swa:access` and the banner re-reads on it; otherwise a fresh
  sign-in would only see the banner on the next visit.
- **Welcome back on `/pay`** (`WelcomeBack.jsx`, `lapsedSongs.js`): a
  signed-in account whose `expiresOn` has passed sees "Welcome back" with up to
  3 favorites (most-viewed first) or, with no favorites, its 3 most-viewed
  songs from its own `songViews/<uid>` row. Same choice as the win-back email.
- **WelcomeBack loads its own data.** `/pay` is a top-level route in
  `index.jsx`, outside `App`, so it gets neither the index nor the merged
  favorites. It reads the account's own `favorites/<uid>` and
  `songViews/<uid>` rows, merges this device's saved favorites, and uses
  `window.fetchedBhajans` or fetches `/bhajan-index2.json` (cached by the
  service worker). Found on the live site: the first version took them as
  props from `App` and rendered nothing.
- **Titles, not links.** An expired account can't open lyrics, so a link
  would bounce straight back to `/pay`.
- **Ported, not imported.** `functions/src/campaigns.js` carries the email
  HTML and highlight logic; the client needs only the pick and sort, which
  `lapsedSongs.js` repeats with its own tests.

## Rejected

- **Server-side dismiss state.** A per-device dismiss is enough for a nudge
  and needs no new rules.
- **A banner on every page.** Search is where members land; the song viewer
  stays uncluttered.
- **Linking titles to Search results.** A lapsed member's next step is to
  renew; extra links compete with the plan buttons.
