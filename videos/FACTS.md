# Facts the walkthrough may state

Every spoken or on-screen claim in `videos/walkthrough/src/scenes.json` maps to a line here.

| Claim | Source |
|---|---|
| Search tolerates different spellings of a name | `src/bkey.js`, `src/searchRank.js`; README "Fuzzy bhajan search" |
| Search by year or decade (`1985`, `1980s`) and by book-page (`vol5-69`) | `src/Search.jsx`, `src/searchRank.js` |
| Deity/language tags and menus filter the list; Clear resets | `src/Search.jsx` (`Filter bhajans` group, chips) |
| Details show books and pages, sheet music by key, samples, Amazon link, year | `src/Search.jsx` info modal |
| Samples are short excerpts, not the whole song | sample files run about a minute (e.g. `samples-cd/01 Gopala Govinda Krishna.mp3`, 75 s with the ending) |
| Favorites live under the Favorites tab and sync when signed in | `src/App.jsx` (`favorites/<uid>` merge) |
| Lyrics open on the song's page; arrows/keys turn pages; the phone top bar auto-hides | `src/RenderPage.jsx` |
| Dark mode turns the lyrics light on dark; a third setting follows the device | `src/DarkModeToggle.jsx`, `src/ThemeContext.jsx`, `src/InvertiblePDF.jsx` |
| Musician mode shows key, raga, taal; Music filters by key/raga/taal/tempo; raga names are searchable | `src/MusicianMode.jsx`, `src/musicFilters.js` |
| For musicians: voice, piano, guitar, ukulele, bansuri, flute, tabla; transpose; details are automatic and may be approximate | `src/MusicianDetails.jsx`, `src/InstrumentViews.jsx`, `src/prefs.js` |
| Sheet music key change; the recording's key is marked in musician mode; last key remembered | `src/RenderPage.jsx` (`Key` group, `· recording`) |
| Continue where you left off; Bhajan of the day | `src/engagement.js` |
| Report a bhajan problem | `src/Search.jsx` |
| Magic-link and password sign-in; Forgot Password sends a reset email; link expires in an hour; magic link as an alternative | `src/Login.jsx`, `functions/src/mail.js` (`AUTH_COPY.reset`) |
| Lyrics books are saved on the device for offline use | `src/pdfPrefetch.js`, `vite.config.js` (`pdfs-cache`) |
| Proceeds, after taxes and payment fees, go to Embracing the World; use the same email; activation is manual, up to two business days | `src/Pay.jsx` |

## Never claim

- Prices (they live on the Pay page and may change).
- "Works on every device" or "100% offline" (offline access lapses after three months without going online, `src/firebase.js`).
- That samples are full songs or full recordings.
- Anything about notifications (the prompt only shows in production for some users).
