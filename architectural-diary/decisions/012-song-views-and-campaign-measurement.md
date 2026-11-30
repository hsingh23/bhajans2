# 012 — Song views and campaign measurement

**Date:** 2026-11-29 · **Status:** active

## Context

The win-back and what's-new emails (PR #79) are built around each person's
favorites, but about a quarter of active subscribers have none. The emails
also needed a way to tell whether they work, without exporting personal data.

## Decision

- **A view is 30 seconds of visible time with one song open** (lyrics or
  sheet music). The timer is keyed to the song, so page turns and switching to
  its sheet music don't restart it; hidden-tab time is not counted; leaving
  before 30 s counts nothing. Signed-in accounts only.
- **Stored at `songViews/<uid>/<song key>` as a plain counter.** The key is the
  song name (as in `favorites`), not the URL's numeric id, which is a position
  in the sorted index and shifts when songs are added. `. # $ [ ] / %` are
  percent-encoded so every name is a legal key (four current names contain
  `.`), and `decodeURIComponent` reverses it.
- **Rules allow only +1 on one's own counts**
  (`newData.val() === (data.exists() ? data.val() + 1 : 1)`), written with
  `increment(1)` so offline and concurrent tabs merge on the server. Reads are
  own-account only. Deleting one's own counts is allowed.
- **Campaign fallback:** favorites win; with none, the top 3 viewed songs
  (most views first, ties by name) are shown with wording that says "opened
  most", never "favorites".

- **Campaign card counts are computed server-side** in `getSalesDashboard`
  (same admin check, same no-cache response) and return counts only.
  Failures go to a separate `campaignFailures` node, so the claim/release
  logic that prevents double sends is unchanged. Opt-outs have no campaign id,
  so "opted out" means a sent recipient who opted out at or after their send.
  "Renewed" uses the dashboard's deduplicated live, non-manual purchases.

- **Monthly founder note is drafted, never sent, by its script.**
  `scripts/monthly-news.cjs` builds a plain-text draft from last month's
  user-facing feat/fix commit subjects (ranked by app files touched, with a
  bump for subjects carrying a count), and runs the features campaign as a dry
  run. The campaign id names the send month (`features-2026-12` covers
  November) so it never shares claims with the original feature-list email.
  Sending stays a separate, explicit `send-campaign.cjs --news=... --send --yes`.

## Rejected alternatives

- Counting in GA4 only: campaigns read Firebase server-side and need per-account
  counts; GA4 export would also need personal identifiers.
- A timestamped event log per view: more storage and more personal history than
  "which songs do you sing most" needs.
- Using the URL id as the key: breaks when the index is regenerated.
- Keeping failed claims in `campaignLog` with a "failed" status: every
  reader of the claim (reruns, the tick's remaining count) would need to learn
  to treat it as unclaimed; a separate node can't cause a skipped or repeated send.
- Writing the monthly note with an LLM: adds a key and nondeterminism to a
  script that should be cheap to rerun; the draft is meant to be edited.
- Tracking pixels / click tracking for campaign attribution: not needed for the
  30-day renewal question and adds personal tracking.

## Consequences

- Counts start at deploy time; there is no history before 2026-11-29.
- A determined user can inflate their own counts one at a time; this only
  affects which of their own songs their own email names.
- Production rules are deployed by merging only the `songViews` node into the
  live rules (see `docs/admin-analytics.md`), never by uploading the file blind.
