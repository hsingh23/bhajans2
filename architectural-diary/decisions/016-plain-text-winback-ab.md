# 016 — Plain-text win-back with an earned credit, split 50/50

**Date:** 2026-12-06 · **Status:** built, not sent

## Context

The designed win-back email (`renderWinback`) has reached 0 people because SES
production access was denied. Short plain-text notes from a named person, and
a credit framed as earned rather than a pushed discount, are worth testing
against it before the first real send.

## Decision

- **`renderWinbackPlain`** (`functions/src/campaigns.js`): from "Harsh from
  Sing with Amma", no HTML. One line naming their top song ("<song> is still
  here. Come sing it with us again?"), one renew link, and the credit with the
  reason they earned it: songs opened, else favorites saved, else being a past
  member. The unsubscribe link, List-Unsubscribe headers and postal address
  are kept, as in `renderNews`.
- **Win-back ids start with `winback-`.** The script refuses any other id
  for the winback campaign, because the no-second-win-back check scans only
  those ids (Codex review, 2026-12-06).
- **`send-campaign.cjs winback --ab=plain --id=<id>`** splits recipients by
  `sha256("winback-ab:" + uid)` into `<id>-designed` and `<id>-plain`. Each
  arm is its own campaign id, so the admin analytics campaign card compares
  sent, opted out and renewed per arm with no new code.
- **Nobody gets two win-backs.** Every winback run, with or without `--ab`,
  skips anyone claimed under any `winback-*` id: either arm, an earlier wave,
  or `campaign-tick`'s default `winback-2026-11`. Only `--repeat-winback`
  allows a second wave. An address already mailed under one uid is not
  mailed again under another uid.
- **No credit is invented.** The Shopify checkout has no credit mechanism, so
  the amount and code come from `--credit-amount` and `--credit-code` (a
  discount the owner creates in Shopify). `--send` refuses without them;
  previews and `--to-me` use the placeholder `[CODE-NOT-SET]`.
- `campaign-tick.cjs` is unchanged: the unattended rollout still sends only
  the designed emails.

## Rejected

- **A random split per run.** Reruns would move people between arms.
- **One campaign id with the arm stored on the claim.** The analytics card
  groups by id; separate ids need no dashboard change.
- **Automatic Shopify discount creation.** That touches the shop's settings
  and money; it is the owner's call.

## Testing

Dry run on 2026-12-06: 278 lapsed accounts in the plain arm and 325 in the
designed arm, nothing sent. Two plain variants (with and without favorites)
were mailed to the operator only via Mailjet and received.
