---
name: edit-recording
description: Cut dead air and retakes out of a Sing with Amma screen or talking recording (walkthroughs, feature demos, founder videos) with videos/edit/edit.ts, then prove the cut by re-transcribing the output with Deepgram and diffing it against the source. Use when asked to tighten, clean up, trim pauses from, or remove retakes from a recording in this repo, or to check that an edit didn't clip any words.
---

# Edit a recording

The pipeline gives you ears: a word-level transcript of the source, a cut list
built from it, and a second transcript of the result to check nothing was
clipped. Pattern from Cole Medin's edit-video skill; Deepgram `dg` replaces
Whisper, ffmpeg does the cuts. Details: `videos/edit/README.md`.

## Run it

```bash
bun videos/edit/edit.ts run <video> [--ws <dir>] [--min 0.6] [--keep 0.25] [--drop-retakes]
```

Default workspace: `videos/edit/work/<name>/` (git-ignored). It writes
`words.json`, `plan.json`, `clean.mp4` and `report.md`. Each step can be rerun on
its own: `bun videos/edit/edit.ts plan|render|validate <ws>`.

## Steps

1. **Run** on the raw recording. Pauses of `--min` seconds or more shrink to
   `--keep` seconds. Speech keeps 0.12 s before and 0.25 s after each word.
2. **Read `report.md`.** PASS needs four things:
   - no word straddles a cut;
   - no word is lost at a cut edge, meaning the first or last kept word of a range;
   - no join is silent for longer than `--min`;
   - at least 90% of kept words come back from the re-transcript.

   What to do with what it reports:
   - A word lost at a cut edge is a clipped start or end. Fix it with
     `overrides.json` `{"keep": [[a, b]]}` around that word, then rerun
     `plan`, `render` and `validate`.
   - A word lost mid-range with another word heard in its place is a
     mishearing. Listen to that spot before changing anything.
3. **Retakes** are only flagged by default (`## Retakes` in the report): a
   segment whose first 3 to 6 words reappear at the start of one of the next 3
   segments. Watch both takes. Then either rerun with `--drop-retakes`, which
   keeps the later take, or put the exact range in `overrides.json`
   `{"drop": [[a, b]]}`.
4. **Deliberate beats** (waiting for a page to load on screen, a musical
   pause) are protected with `overrides.json` `keep` ranges.
5. **Look before you ship.** Check frames around a few joins:
   `image-sheet` on `clean.mp4`, or open it. The report does not check the
   picture.

## Rules

- Never upload, publish or send the result. Hand the file to the owner.
- Deepgram is billed per minute of audio. One run transcribes the source and
  the output once each, about 2× the recording length.
- Music under the voice hides pauses from ffmpeg silence detection. Cuts come
  from word gaps, so music jumps at each cut. Edit the voice track before
  mixing music when you can.
