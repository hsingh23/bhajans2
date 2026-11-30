const { test } = require("node:test");
const assert = require("node:assert/strict");
const news = require("../../scripts/monthly-news.cjs");

test("monthly news: id features-2026-12 covers November", () => {
  const opts = news.parseArgs(["--id=features-2026-12"]);
  assert.equal(opts.month, "2026-11");
  assert.equal(news.parseArgs(["--id=features-2027-01"]).month, "2026-12");
  assert.throws(() => news.parseArgs(["--id=winback-2026-12"]), /features-YYYY-MM/);
});

test("monthly news keeps user-facing feat/fix commits and drops internal ones", () => {
  const commits = [
    { sha: "a1", subject: "feat: search bhajans by year or decade", files: ["src/Search.jsx", "src/Search.test.jsx"] },
    { sha: "b2", subject: "fix: rate-limit the public sendAuthEmail callable", files: ["src/Login.jsx"] },
    { sha: "c3", subject: "feat: email campaigns card on the admin analytics page", files: ["src/SalesDashboard.jsx"] },
    { sha: "d4", subject: "feat: add 297 songs in a new lyrics book", files: ["public/bhajan-index2.json"] },
    { sha: "e5", subject: "fix: keep every live purchase in the archive", files: ["admin-functions/analytics.cjs"] },
    { sha: "f6", subject: "chore: update dependencies", files: ["src/App.jsx"] },
    { sha: "g7", subject: "fix: tidy the info modal", files: ["src/Search.test.jsx"] },
    { sha: "h8aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", subject: "fix(ui): let long lines wrap on phones", files: ["src/App.css"] },
    { sha: "i9bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", subject: "fix: show the heart in dark mode", files: ["src/App.css"] },
  ];
  // --skip takes an abbreviated or a full hash.
  const picked = news.selectCommits(commits, ["h8aaaaa", "i9bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"]);
  assert.deepEqual(picked.feat.map((f) => f.sha), ["a1", "d4"]);
  assert.deepEqual(picked.fix.map((f) => f.sha), []);
  const { text, used } = news.draft("2026-11", picked);
  assert.match(text, /^Subject: What's new in Sing with Amma this November\n/);
  // The counted change ranks first among the picks but the list stays newest first.
  assert.deepEqual(used.map((u) => u.sha), ["a1", "d4"]);
  assert.match(text, /- Search bhajans by year or decade\.\n- Add 297 songs in a new lyrics book\./);
  assert.match(text, /just reply to this email/);
});
