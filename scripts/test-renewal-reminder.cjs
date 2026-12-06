#!/usr/bin/env node
// Previews the renewal reminder copies (plain and year-in-songs) and, with
// --to-me, mails them to the operator only. Never reads members or sends to them.
//
//   node scripts/test-renewal-reminder.cjs                 # write previews, send nothing
//   node --env-file=<main checkout>/functions/.env.local scripts/test-renewal-reminder.cjs --to-me
//
// Songs come from a fixed sample run through the same lookup as the scheduled
// job (resolveViewed over the shipped index), so the links are real.

const fs = require("node:fs");
const path = require("node:path");
const mail = require("../functions/src/mail.js");
const { resolveViewed } = require("../functions/src/campaigns.js");

const OPERATOR = { email: "hisingh1@gmail.com", name: "Harsh" };
const root = path.resolve(__dirname, "..");
const out = path.join(root, "node_modules/.cache/renewal-reminder");
const toMe = process.argv.includes("--to-me");

const bhajans = JSON.parse(fs.readFileSync(path.join(root, "public/bhajan-index2.json"), "utf8"));
// Three well-known songs, as if opened 9, 5 and 3 times.
const sample = Object.fromEntries(
  bhajans
    .filter((b) => b?.n && b.l?.some((l) => /^vol\d-\d+$/.test(l)))
    .slice(40, 43)
    .map((b, i) => [b.n, [9, 5, 3][i]]),
);
const { songs } = resolveViewed(sample, bhajans, {}, { campaign: "renewal-reminder-test", limit: 3 });
const year = { songs: songs.map(({ title, url }) => ({ title, url })), favorites: 12 };

const validUntil = (days) =>
  new Date(Date.now() + days * 86400000).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const cases = [
  { key: "year-7d", daysLeft: 7, year },
  { key: "year-1d", daysLeft: 1, year },
  { key: "year-favorites-only-7d", daysLeft: 7, year: { songs: [], favorites: 1 } },
  { key: "plain-7d", daysLeft: 7, year: null },
];

fs.mkdirSync(out, { recursive: true });
for (const c of cases) {
  const r =
    (c.year && mail.renderRenewalYearInSongs({ name: OPERATOR.name, daysLeft: c.daysLeft, validUntil: validUntil(c.daysLeft), year: c.year })) ||
    mail.renderRenewalReminder({ name: OPERATOR.name, daysLeft: c.daysLeft, validUntil: validUntil(c.daysLeft) });
  fs.writeFileSync(path.join(out, `${c.key}.html`), r.html);
  fs.writeFileSync(path.join(out, `${c.key}.txt`), `Subject: ${r.subject}\n\n${r.text}\n`);
}
console.log(`Previews in ${out}`);

if (toMe) {
  const apiKey = process.env.MAILJET_AUTH_HEADER;
  if (!apiKey) throw new Error("MAILJET_AUTH_HEADER missing; run with --env-file=<main checkout>/functions/.env.local");
  // Every message is forced to the operator, whatever the caller passed.
  const realFetch = global.fetch;
  global.fetch = async (url, options) => {
    if (url !== "https://api.mailjet.com/v3.1/send") throw new Error("Unexpected mail endpoint");
    const body = JSON.parse(options.body);
    for (const m of body.Messages) {
      m.To = [{ Email: OPERATOR.email, Name: OPERATOR.name }];
      delete m.Cc;
      delete m.Bcc;
      m.Subject = `[TEST renewal reminder] ${m.Subject}`;
    }
    return realFetch(url, { ...options, body: JSON.stringify(body) });
  };
  (async () => {
    for (const c of cases) {
      await mail.renewalReminderEmail({ email: OPERATOR.email, name: OPERATOR.name, daysLeft: c.daysLeft, validUntil: validUntil(c.daysLeft), apiKey, year: c.year });
      console.log(`sent ${c.key} to the operator`);
    }
  })().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
