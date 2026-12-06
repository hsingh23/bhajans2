# 015 — Year-in-songs renewal reminder, off by default with a 10% holdout

**Date:** 2026-12-06 · **Status:** active (enabled 2026-12-06)

## Context

The 7-day and 1-day renewal reminder (`sendRenewalReminders`, every 6 hours)
was a generic "your access ends" note with one button. It is already live and
mails real members through Mailjet, so any change to its copy reaches them on
the next deploy of the `default` functions.

## Decision

- **New copy** (`renderRenewalYearInSongs`, `functions/src/mail.js`): opens
  with the member's top 3 songs by 30-second views (tracked lyrics links,
  same lookup as the win-back email, `resolveViewed`) and their favorites
  count, then offers 1 year ($10) and 5 years ($40, "$8 a year") as two
  buttons to `/pay` with `utm_content=plan-1y|plan-5y`. Prices match
  `src/Pay.jsx` PLANS.
- **Honest wording.** Views exist only since 2026-11-29, so the email says
  "the bhajans you sang most", not "your year".
- **Falls back to the plain reminder** when a member has no views and no
  favorites, or when the index or database lookup fails. A lookup never fails
  a reminder.
- **Index at runtime.** The bhajan index is not in the functions bundle; the
  job fetches `https://sing.withamma.com/bhajan-index2.json` once per
  instance.
- **10% holdout, deterministic.** `sha256(uid:expiresOn)` picks "holdout" for
  10% of subscriptions, so retries of one reminder never switch copy. The
  copy sent is recorded at `messages/<uid>/reminders/<expiresOn>_<kind>/variant`
  (`year`, `year-fallback`, `holdout`, `control`) for comparing renewals.
- **Recorded outside the send's try block.** A failed variant write must not
  release the email claim, which would resend an email that already went out
  (the existing retry test caught this).
- **Lookups trip off for the run.** The first failed or timed-out lookup
  turns lookups off for the rest of that run (plain copy, recorded as
  `year-error`), and the function's timeout is 300 s, so an outage can't use
  up the run while claimed reminders wait (Codex review, 2026-12-06).
- **Switch in code.** `YEAR_IN_SONGS_ENABLED` in
  `functions/src/engagement.js`; while false every reminder is the plain copy
  and is recorded as `control`. The owner turned it on on 2026-12-06. Turning it on is a reviewed code change plus
  `bun run deploy:functions`, not a machine-local env file.

## Rejected

- **Deploying with the feature on.** It changes what real members receive;
  that is the owner's call.
- **Random holdout per send.** The job retries every 6 hours; a random pick
  could send both copies to one person.
- **Direct Shopify cart links in the email.** `/pay` attaches the GA client
  id for purchase attribution and shows the account email check.

## Testing

`scripts/test-renewal-reminder.cjs` writes previews of four cases and, with
`--to-me`, mails them to the operator only (recipients are overwritten in the
transport). Sent and received 2026-12-06.
