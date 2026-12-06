# 013 — Own-row reads for /paid, /admin, /beta and /confirmBeta

**Date:** 2026-12-06 · **Status:** active

## Context

`database.rules.json` gave `".read": "auth != null"` on the whole `/paid`,
`/admin`, `/beta` and `/confirmBeta` nodes, and `".write": "auth != null"` on
the whole `/confirmBeta` and `/confirmPayment` nodes. Any signed-in account
could therefore read every member's order record (order ids, amounts, expiry
dates), every beta signup's email and name, and the admin list, or wipe
`/confirmBeta`.

The client only ever reads its own row: `paid/<uid>/expiresOn`
(`src/firebase.js`), `admin/<uid>` (`Admin.jsx`, `util.jsx`, `Login.jsx`),
`beta/<uid>` and `confirmBeta/<uid>` (`Beta.jsx`). Admin pages and every
function use callables or the Admin SDK, which ignore rules. Nothing reads or
writes `/confirmPayment` any more.

## Decision

- Move the reads under `$userId` with `auth != null && auth.uid === $userId`.
  RTDB rules cascade (a read granted on a parent cannot be taken back by a
  child), so the parent `.read` is removed, not just narrowed.
- Keep the admin `.write` and `paid/.indexOn: ["expiresOn"]` on the parents:
  admins still grant access from the client, and `sendRenewalReminders`
  queries by `expiresOn`.
- `confirmBeta/<uid>` is readable and writable by its owner only.
- `/confirmPayment` is `false` for both.
- `/beta` was not in the original finding, but had the same open read and the
  client reads only `beta/<uid>`, so it is scoped the same way.
- `scripts/check-access-rules.mjs` (run by `bun run test:rules` on the
  emulator) seeds rows as the emulator owner and checks both sides: each
  account reads its own row, another account and a signed-out visitor are
  denied on the row and on the node roots, and an admin can still write.

## Rejected

- **Admin read on other rows from the client.** No client code needs it; the
  admin dashboard reads through callables.
- **Deleting `/confirmPayment` data.** Locking it is enough and reversible.

## Notes

Live rules were fetched before the deploy and differed from master only in
the missing `authEmailLimits` block (already deny-by-default), so the deploy
overwrote no unrecorded production change.
