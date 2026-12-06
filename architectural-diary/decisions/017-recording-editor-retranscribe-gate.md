# 017 — Recording editor with a re-transcribe-and-diff gate

**Date:** 2026-12-06 · **Status:** active

## Context

Videos for the app (the pay-page walkthrough, campaign tours, founder notes)
are cut by hand or not at all. Cole Medin's open-source edit-video skill gives
an agent "ears": a word-level transcript drives the cuts, and a second
transcript of the output is diffed against the source to catch clips that
start mid-sentence or drop a word.

## Decision

- **Repo skill plus one script.** `.claude/skills/edit-recording/SKILL.md`
  tells an agent how to run and judge the edit; `videos/edit/edit.ts` (bun +
  TypeScript, per the owner's tooling rules) does transcribe → plan → render →
  validate, with `bun test videos/edit`.
- **Deepgram instead of Whisper.** `dg` (nova-3) is already installed and
  signed in on this machine; it returns word timings in one call and needs no
  local model.
- **Cuts come from word gaps, with padding,** not from silence detection:
  ffmpeg's silencedetect can't see pauses under music, and Deepgram's word
  ends run early, so 0.25 s is kept after a word and 0.12 s before one.
- **Retakes are flagged, not dropped,** unless `--drop-retakes` (keeps the
  later take) or an `overrides.json` range says so, as in the original skill.
- **The gate:** every kept source word must come back from a transcript of
  the output, no word may straddle a cut, and no join may be silent for more
  than 0.3 s. Substitutions within 0.5 s count as spelling variants.

## Rejected

- **Running the upstream scripts.** They are Python with faster-whisper and
  several heavy dependencies; the owner's rule is bun + TypeScript for new
  scripts, and downloaded code isn't run unread.
- **Waveform-refined cut points, eye strips, punch-ins, loudness levelling.**
  Worth adding when a human-recorded video needs them; the gate shows whether
  the simple padding is enough first.

## First run

The walkthrough (278.5 s → 240.4 s, 18 cuts) passed with 677 of 680 words and
3 spelling variants. Its gaps are deliberate scene beats in a TTS video, so it
proves the pipeline, not the edit; see `videos/edit/README.md`.
