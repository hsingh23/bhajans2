# Recording editor: cut, then prove the cut

`edit.ts` trims dead air and (on request) earlier retakes from a talking or
screen recording. It then re-transcribes the result and diffs it against the
source, so a clip that starts mid-word or drops a word fails instead of
shipping. The agent instructions live in `.claude/skills/edit-recording/SKILL.md`.

The pattern comes from Cole Medin's open-source edit-video skill
(github.com/coleam00/skills, `.claude/skills/edit-video`). That skill uses
local faster-whisper, waveform-refined cut points, eye strips and loudness
levelling. This version keeps three of its parts: word-level transcript in,
edit list out, and re-transcribe-and-diff as the gate. It swaps Whisper for
Deepgram (`dg`, nova-3).

```bash
bun videos/edit/edit.ts run <video> [--ws dir] [--min 0.6] [--keep 0.25] [--drop-retakes]
bun test videos/edit
```

| Step | What it does |
|---|---|
| transcribe | ffmpeg → 16 kHz mono WAV → `dg -o json listen --model nova-3` → `words.json` (word, start, end) |
| plan | removes lead-in, tail, and every gap ≥ `--min` s down to `--keep` s; keeps 0.12 s before and 0.25 s after each word (Deepgram ends run early); flags retakes (same 3–6 opening words within the next 3 segments); applies `overrides.json` `drop` / `keep` |
| render | ffmpeg `trim`/`atrim` per kept range, 8 ms / 15 ms audio fades, `concat` → `clean.mp4` (H.264 CRF 20, AAC) |
| validate | re-transcribes `clean.mp4` with 1 s of lead silence, LCS word diff against the kept source words → `report.md`, exit 1 on failure |

Failures: a word straddling a cut; a lost word at a cut edge (the first or last
kept word of a range, including the very start and end); a join silent for
longer than `--min`; or fewer than 90% of kept words coming back. A lost word
mid-range with another word heard in its place is a mishearing, reported only.
At a cut edge the replacement must be close in spelling and length
("Umma"/"Amma" passes, a clipped "ma" for "Amma" does not).

## First run: the pay-page walkthrough (2026-12-06)

Source: `videos/walkthrough/output/sing-with-amma-walkthrough.mp4`.

- 278.5 s became 240.4 s: 18 cuts, 38.2 s removed, 0 retakes flagged.
- PASS. 677 of 680 kept words came back. The other 3 were heard as spelling
  variants: Kupala/Gopala, the/a, Umma/Amma.
- The validator earned its place on this run. The first validation found 185
  "missing" words. The cause was the validator's own `adelay`, which delayed
  only the left channel, so the mono mix echoed. Fixed with `all=1`.

This source is the wrong kind of input, and the next run should be different:

- It is ElevenLabs narration laid over timed scenes. Its gaps are deliberate
  scene beats with footage, and it has no retakes, so cutting them gives hard
  scene cuts.
- The script is built for unscripted human recordings, such as a founder
  video or a Loom-style demo, where pauses and restarts are mistakes.
- Next step: run it on one such recording with `--drop-retakes` off, and read
  the flagged retakes before dropping any.

## Cost

Deepgram bills per audio minute. One `run` transcribes the source and the
output once each, so it costs about 2× the recording length (about 9 minutes
of audio for the walkthrough). Each extra `validate` adds the output length
again.
