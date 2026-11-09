# Sing with Amma walkthrough video

A 4½-minute tour of every user feature, embedded (via Loom) on the `/pay` page.
Remotion project; the footage is real recordings of the app.

## Pipeline

1. **Demo-mode app** (no real accounts, no network to Firebase):
   ```bash
   bunx vite --config videos/walkthrough/capture/vite.capture.config.js   # from the repo root, port 5181
   ```
   `capture/demo/` stands in for `src/firebase.js`, `firebase/auth` and `src/notifications.js`:
   a signed-in member `demo@example.com`, sign-in and reset emails that only show the toast.
2. **Footage**: the clip flows are in `../promo.config.json` (`capture.clips`), recorded with the
   promo-videos skill's `record.mjs` at 2x into `public/footage/` (git-ignored):
   ```bash
   node ~/.claude/skills/promo-videos/scripts/capture/record.mjs --config ../promo.config.json \
     --style walkthrough --url http://localhost:5181 --scale 2
   ```
   `capture/reset-email.html` is the real branded reset email (`functions/src/mail.js`) rendered
   with demo values, filmed for the password-reset step.
3. **Script**: `src/scenes.json` (one line of narration per scene; claims checked against `../FACTS.md`).
4. **Voice**: ElevenLabs `eleven_v4`, voice "Mira" (`rdEyNni8e60Jlx1RsV9N`), one take per scene via
   `sag` from `capture/vo-text/*.txt`, normalized to -16 LUFS into `public/audio/vo-norm/`.
5. **Music**: ElevenLabs sound generation, a 30 s seamless loop (`public/audio/music.mp3`), ducked under the voice.
   The samples scene plays the last 9 s of the site's own "Gopala Govinda Krishna" sample.
6. **Timing**: `node capture/timing.mjs` writes `src/timing.json` from the take and clip lengths.
7. **Render**: `npx remotion render src/index.ts Walkthrough output/walkthrough.raw.mp4 --crf=20`, then
   `loudnorm.sh` to -16 LUFS → `output/sing-with-amma-walkthrough.mp4`, uploaded with `loom-send`.

To change a line: edit `src/scenes.json` and `capture/vo-text/<id>.txt`, regenerate that one take,
normalize it, rerun `capture/timing.mjs`, render.
