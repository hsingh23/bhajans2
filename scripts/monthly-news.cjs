#!/usr/bin/env node
// Monthly founder email: turns last month's user-facing feat/fix commits on
// origin/master into a short plain-text note from Harsh, then runs a DRY RUN of
// the features campaign with it. This script never sends anything.
//
//   node --env-file=functions/.env.local scripts/monthly-news.cjs [options]
//
//   --id=features-YYYY-MM   campaign id (default: features-<this month>); the note
//                           covers the month before it, so features-2026-12 covers November
//   --month=YYYY-MM         cover this month instead
//   --skip=<sha,sha>        leave these commits out of the draft
//   --text=<file>           use an edited note instead of the generated draft
//   --no-dry-run            only write the draft, don't run send-campaign
//
// Writes <out>/news.txt (the draft to review or edit) and the dry-run previews
// (preview-*.txt, summary.json, recipients.csv) to
// node_modules/.cache/campaigns/<id>/. To send it later, an operator runs
// send-campaign.cjs features --news=<that file> --id=<id> with --to-me or --send --yes.

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const MAX_FEATURES = 7;
const MAX_FIXES = 3;
// Commits that only change these are not something a singer would notice.
const USER_FILES = /^(src\/(?!.*\.test\.)(?!Admin|SalesDashboard|RequireAdmin)|public\/(bhajan-index2|bhajan-music|music-reference)\.json$|index\.html$)/;
// Internal work that touches app files but isn't news to a singer.
const INTERNAL = /\b(campaign|analytics|GA4|Tag Manager|rate-limit|deploy|song views?|view timer|sales|dashboard|unsubscribe|reminder|push token|build|lockfile|deps?)\b/i;

function parseArgs(argv) {
  const opts = { dryRun: true, skip: [] };
  for (const arg of argv) {
    const [key, value] = arg.replace(/^--/, "").split("=");
    if (key === "id") opts.id = value;
    else if (key === "month") opts.month = value;
    else if (key === "skip") opts.skip = value.split(",").filter(Boolean);
    else if (key === "text") opts.text = value;
    else if (key === "no-dry-run") opts.dryRun = false;
    else throw new Error(`Unknown option --${key}`);
  }
  const now = new Date();
  opts.id ||= `features-${now.toISOString().slice(0, 7)}`;
  const idMonth = opts.id.match(/^features-(\d{4})-(\d{2})$/);
  if (!idMonth) throw new Error("--id must look like features-YYYY-MM");
  if (!opts.month) {
    const d = new Date(Date.UTC(Number(idMonth[1]), Number(idMonth[2]) - 2, 1));
    opts.month = d.toISOString().slice(0, 7);
  }
  if (!/^\d{4}-\d{2}$/.test(opts.month)) throw new Error("--month must be YYYY-MM");
  opts.out = path.join(root, "node_modules/.cache/campaigns", opts.id);
  return opts;
}

const monthName = (month) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

/** feat/fix commits of `month` (UTC) on origin/master, newest first, with their files. */
function commitsIn(month) {
  const start = `${month}-01T00:00:00Z`;
  const next = new Date(start);
  next.setUTCMonth(next.getUTCMonth() + 1);
  try {
    execFileSync("git", ["fetch", "-q", "origin", "master"], { cwd: root, stdio: "ignore" });
  } catch {
    console.warn("Could not fetch origin/master; using the local copy.");
  }
  const log = execFileSync(
    "git",
    ["log", "origin/master", "--no-merges", `--since=${start}`, `--until=${next.toISOString()}`, "--format=@@%H%x09%s", "--name-only"],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
  return log
    .split("@@")
    .filter(Boolean)
    .map((chunk) => {
      const [head, ...files] = chunk.trim().split("\n");
      const [sha, subject] = head.split("\t");
      return { sha, subject, files: files.filter(Boolean) };
    });
}

/** "feat(x): search bhajans by year or decade" -> { type: "feat", text: "Search bhajans by year or decade." } */
function toLine(subject) {
  const match = subject.match(/^(feat|fix)(\([^)]*\))?!?:\s*(.+)$/);
  if (!match) return null;
  const text = match[3].trim().replace(/\.$/, "");
  return { type: match[1], text: `${text[0].toUpperCase()}${text.slice(1)}.` };
}

function selectCommits(commits, skip = []) {
  const picked = { feat: [], fix: [] };
  const seen = new Set();
  for (const c of commits) {
    // Full hashes inside, so a full or abbreviated --skip both match.
    if (skip.some((s) => s && c.sha.startsWith(s.toLowerCase()))) continue;
    const line = toLine(c.subject);
    if (!line || INTERNAL.test(c.subject) || !c.files.some((f) => USER_FILES.test(f))) continue;
    if (seen.has(line.text)) continue;
    seen.add(line.text);
    // Rough size of the change for a singer: app files touched, plus a bump for
    // subjects with a real count ("297 songs", "852 songs").
    const appFiles = c.files.filter((f) => USER_FILES.test(f)).length;
    const counted = /\b\d{2,}\b/.test(c.subject) ? 5 : 0;
    picked[line.type].push({ ...line, sha: c.sha, order: picked[line.type].length, weight: appFiles + counted });
  }
  return picked;
}

/** The `limit` biggest changes, kept in newest-first order. */
const biggest = (list, limit) =>
  [...list]
    .sort((a, b) => b.weight - a.weight || a.order - b.order)
    .slice(0, limit)
    .sort((a, b) => a.order - b.order);

function draft(month, picked) {
  const name = monthName(month);
  const features = biggest(picked.feat, MAX_FEATURES);
  const fixes = biggest(picked.fix, MAX_FIXES);
  const moreFixes = picked.fix.length - fixes.length;
  const lines = [
    `Subject: What's new in Sing with Amma this ${name}`,
    "",
    `Here's what changed in Sing with Amma in ${name}.`,
    "",
    "New:",
    ...features.map((f) => `- ${f.text}`),
  ];
  if (fixes.length) {
    lines.push("", "Fixed:", ...fixes.map((f) => `- ${f.text}`));
    if (moreFixes > 0) lines.push(`- ...and ${moreFixes} smaller fix${moreFixes === 1 ? "" : "es"}.`);
  }
  lines.push(
    "",
    "Everything is live now at https://sing.withamma.com/ - open a bhajan to try it.",
    "",
    "If something doesn't work the way you expect, or there's a bhajan you'd like added, just reply to this email. It comes straight to me.",
  );
  return { text: `${lines.join("\n")}\n`, used: [...features, ...fixes] };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opts.out, { recursive: true, mode: 0o700 });
  const newsFile = path.join(opts.out, "news.txt");
  if (opts.text) {
    fs.copyFileSync(opts.text, newsFile);
    console.log(`Using the edited note ${opts.text}`);
  } else {
    const commits = commitsIn(opts.month);
    const picked = selectCommits(commits, opts.skip);
    if (!picked.feat.length && !picked.fix.length)
      throw new Error(`No user-facing feat/fix commits on origin/master in ${opts.month}; nothing to write about.`);
    const { text, used } = draft(opts.month, picked);
    fs.writeFileSync(newsFile, text, { mode: 0o600 });
    console.log(`${commits.length} commits in ${opts.month}; ${picked.feat.length} features and ${picked.fix.length} fixes are user-facing; the draft uses: ${used.map((u) => u.sha.slice(0, 7)).join(" ")}`);
  }
  console.log(`Draft: ${newsFile}`);
  if (!opts.dryRun) return;
  // Always a dry run: this script has no way to send.
  const out = execFileSync(
    process.execPath,
    [path.join(__dirname, "send-campaign.cjs"), "features", "--dry-run", `--id=${opts.id}`, `--news=${newsFile}`, `--out=${opts.out}`],
    { cwd: root, encoding: "utf8", env: process.env, stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 26 },
  );
  console.log(out.trim());
  const previews = fs.readdirSync(opts.out).filter((f) => f.startsWith("preview-") && f.endsWith(".txt"));
  console.log(`Previews to review:\n${previews.map((f) => `  ${path.join(opts.out, f)}`).join("\n")}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { toLine, selectCommits, draft, parseArgs };
