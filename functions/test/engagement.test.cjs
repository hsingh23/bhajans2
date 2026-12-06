const { test } = require("node:test");
const assert = require("node:assert/strict");
const { helpers, recordGa4Purchase } = require("../src/engagement.js");
const { renderRenewalReminder } = require("../src/mail.js");
const { reminderDue, safeLink, fallbackClientId, ga4PurchasePayload } = helpers;
const DAY = 86400000;
const NOW = Date.parse("2026-11-07T15:00:00Z");

test("reminders fire once in the 7-day window and once in the last day", () => {
  assert.equal(reminderDue(NOW + 6.5 * DAY, NOW), "7d");
  assert.equal(reminderDue(NOW + 7 * DAY, NOW), "7d");
  assert.equal(reminderDue(NOW + 7 * DAY + 1, NOW), null);
  assert.equal(reminderDue(NOW + 6 * DAY, NOW), null);
  assert.equal(reminderDue(NOW + 3 * DAY, NOW), null);
  assert.equal(reminderDue(NOW + 0.5 * DAY, NOW), "1d");
  assert.equal(reminderDue(NOW - 1, NOW), null);
  assert.equal(reminderDue("not a date", NOW), null);
});

test("announcement links stay on sing.withamma.com", () => {
  assert.equal(safeLink(undefined), "/");
  assert.equal(safeLink("/pay"), "/pay");
  assert.equal(safeLink("https://sing.withamma.com/my-favorites?x=1"), "/my-favorites?x=1");
  assert.equal(safeLink("//evil.example/pay"), null);
  assert.equal(safeLink("https://evil.example/"), null);
  assert.equal(safeLink("javascript:alert(1)"), null);
});

test("GA4 purchase payload carries order, revenue, plan and identity", () => {
  const payload = ga4PurchasePayload({
    clientId: "123.456",
    uid: "u1",
    orderId: "shopify:42",
    value: "40.00",
    currency: "USD",
    lineItems: [
      { variant_id: 37277000794276, price: "40.00", quantity: 1 },
      { variant_id: 999, price: "5.00", quantity: 1 },
    ],
    paidOn: NOW,
  });
  assert.equal(payload.client_id, "123.456");
  assert.equal(payload.user_id, "u1");
  assert.equal(payload.timestamp_micros, NOW * 1000);
  assert.deepEqual(payload.events[0], {
    name: "purchase",
    params: {
      transaction_id: "shopify:42",
      value: 40,
      currency: "USD",
      items: [{ item_id: "37277000794276", item_name: "Sing with Amma 5 years", price: 40, quantity: 1 }],
      engagement_time_msec: 1,
    },
  });
});

test("visitors without a saved GA client id get a stable one from their uid", () => {
  assert.match(fallbackClientId("u1"), /^\d+\.\d+$/);
  assert.equal(fallbackClientId("u1"), fallbackClientId("u1"));
  assert.notEqual(fallbackClientId("u1"), fallbackClientId("u2"));
});

test("GA4 problems never fail an order", async () => {
  assert.equal(await recordGa4Purchase({ uid: "u1", orderId: "o", apiSecret: "" }), false);
  // No Firebase app in tests, so the lookup throws; it must be swallowed.
  assert.equal(await recordGa4Purchase({ uid: "u1", orderId: "o", apiSecret: "s", fetchImpl: async () => ({ ok: true }) }), false);
});

test("renewal reminder email names the date and links to payment", () => {
  const week = renderRenewalReminder({ name: "Devi <b>", daysLeft: 7, validUntil: "November 14, 2026" });
  assert.match(week.subject, /a week left/i);
  assert.match(week.html, /in 7 days/);
  assert.match(week.html, /Devi &lt;b&gt;/);
  assert.match(week.html, /https:\/\/sing\.withamma\.com\/pay/);
  const tomorrow = renderRenewalReminder({ daysLeft: 1, validUntil: "November 8, 2026" });
  assert.match(tomorrow.text, /ends tomorrow/);
});

test("a failed reminder can be retried within its window by the 6-hourly job", () => {
  // Failed at 6.9 days left; the next run is 6 hours later.
  for (const left of [6.9, 1.0])
    assert.equal(reminderDue(NOW + left * DAY - 6 * 3600000, NOW), left > 6 ? "7d" : "1d");
});

// Loads engagement.js with in-memory Firebase, FCM and mail stand-ins.
function loadReminderJob({ pushResults = [], yearInSongs = false, fetchImpl } = {}) {
  const fs = require("node:fs");
  const vm = require("node:vm");
  const tree = {};
  const parts = (path) => path.split("/").filter(Boolean);
  const read = (path) => parts(path).reduce((node, key) => (node == null ? undefined : node[key]), tree);
  const write = (path, value) => {
    const keys = parts(path);
    let node = tree;
    for (const key of keys.slice(0, -1)) node = node[key] = typeof node[key] === "object" && node[key] ? node[key] : {};
    if (value === undefined) delete node[keys.at(-1)];
    else node[keys.at(-1)] = value;
  };
  const ref = (path) => ({
    get: async () => ({ val: () => structuredClone(read(path) ?? null) }),
    remove: async () => write(path, undefined),
    set: async (value) => write(path, value),
    update: async (values) => Object.entries(values).forEach(([key, value]) => write(`${path}/${key}`, value)),
    transaction: async (fn) => {
      const next = fn(read(path) ?? null);
      if (next === undefined) return { committed: false };
      write(path, next);
      return { committed: true };
    },
    orderByChild: () => ({ startAt: () => ({ endAt: () => ({ get: async () => ({ val: () => structuredClone(read(path)) }) }) }) }),
    child: (sub) => ref(`${path}/${sub}`),
  });
  const emails = [];
  const years = [];
  const pushes = [];
  const modules = {
    "firebase-functions/v2/scheduler": { onSchedule: (_, fn) => fn },
    "firebase-functions/v2/https": { onCall: (_, fn) => fn, HttpsError: Error },
    "firebase-functions/params": { defineSecret: () => ({ value: () => "secret" }) },
    "firebase-functions/logger": { info() {}, warn() {}, error() {} },
    "firebase-admin/auth": { getAuth: () => ({ getUser: async (uid) => ({ uid, email: `${uid}@example.com` }) }) },
    "firebase-admin/database": { getDatabase: () => ({ ref: (path = "") => ref(path) }) },
    "firebase-admin/messaging": {
      getMessaging: () => ({
        sendEachForMulticast: async ({ tokens }) => {
          pushes.push([...tokens]);
          const outcome = pushResults.shift() || "success";
          const responses = tokens.map(() =>
            outcome === "success" ? { success: true } : { success: false, error: { code: outcome } },
          );
          return { successCount: responses.filter((r) => r.success).length, responses };
        },
      }),
    },
    "./mail": {
      renewalReminderEmail: async (args) => {
        emails.push(args.email);
        years.push(args.year ?? null);
      },
    },
    "./campaigns": require("../src/campaigns.js"),
  };
  const exports = {};
  let source = fs.readFileSync(require.resolve("../src/engagement.js"), "utf8");
  // Pin the flag per test: year-in-songs tests run with it on, the plain-copy tests with it off.
  const FLAG = /const YEAR_IN_SONGS_ENABLED = (true|false);/;
  assert.match(source, FLAG);
  source = source.replace(FLAG, `const YEAR_IN_SONGS_ENABLED = ${Boolean(yearInSongs)};`);
  vm.runInNewContext(source, {
    exports,
    require: (name) => modules[name] || require(name),
    URL,
    structuredClone,
    Date,
    setTimeout,
    clearTimeout,
    AbortSignal,
    fetch: fetchImpl || (async () => { throw new Error("no network in tests"); }),
  });
  return { run: exports.sendRenewalReminders, tree, emails, years, pushes, write };
}

test("a transient push failure is retried without resending the email", async () => {
  const job = loadReminderJob({ pushResults: ["messaging/server-unavailable", "success"] });
  job.write("paid/u1/expiresOn", Date.now() + 6.5 * DAY);
  job.write("messages/u1/tokens/tok-1", 1);

  await assert.rejects(job.run(), /will be retried/);
  assert.deepEqual(job.emails, ["u1@example.com"]);
  assert.equal(job.pushes.length, 1);

  await job.run();
  assert.deepEqual(job.emails, ["u1@example.com"], "email is not sent twice");
  assert.deepEqual(job.pushes, [["tok-1"], ["tok-1"]], "push is retried");

  await job.run();
  assert.equal(job.pushes.length, 2, "a delivered push is not repeated");
  assert.equal(job.tree.messages.u1.reminders[`${job.tree.paid.u1.expiresOn}_7d`].variant, "control", "plain copy while the feature is off");
});

// ------------------------------------------------ year-in-songs reminder

const { renderRenewalYearInSongs } = require("../src/mail.js");
const { reminderVariant, yearInSongs } = helpers;

test("reminder copy stays plain while the feature is off", () => {
  for (let i = 0; i < 50; i += 1) assert.equal(reminderVariant(`u${i}`, 123, false), "control");
});

test("about 10% of reminders are held out, stably per subscription end date", () => {
  const picks = Array.from({ length: 4000 }, (_, i) => reminderVariant(`uid-${i}`, 1798272550414, true));
  const held = picks.filter((v) => v === "holdout").length / picks.length;
  assert.ok(held > 0.08 && held < 0.12, `holdout share ${held}`);
  assert.ok(picks.every((v) => v === "holdout" || v === "year"));
  assert.equal(reminderVariant("uid-7", 1798272550414, true), reminderVariant("uid-7", 1798272550414, true));
});

const fakeDb = (data) => ({ ref: (path) => ({ get: async () => ({ val: () => data[path] ?? null }) }) });
const index = [
  { n: "amma amma (malayalam)", l: ["vol1-12"] },
  { n: "kanna... un ninaivil (tamil)", l: ["2016-40"] },
  { n: "radhe govinda (hindi)", l: ["vol2-5"] },
  { n: "sri rama (sanskrit)", l: ["vol4-77"] },
];

test("year in songs: top 3 by views with tracked lyrics links, and the favorites count", async () => {
  const db = fakeDb({
    "songViews/u1": { "kanna%2E%2E%2E un ninaivil (tamil)": 9, "sri rama (sanskrit)": 4, "amma amma (malayalam)": 2, "radhe govinda (hindi)": 1 },
    "favorites/u1": { "sri rama (sanskrit)": "1", "radhe govinda (hindi)": "1" },
  });
  const year = await yearInSongs("u1", { db, loadIndex: async () => index });
  assert.deepEqual(year.songs.map((s) => s.title), ["Kanna... Un Ninaivil (Tamil)", "Sri Rama (Sanskrit)", "Amma Amma (Malayalam)"]);
  assert.match(year.songs[0].url, /^https:\/\/sing\.withamma\.com\/pdf\/2016-40\/1\/.*utm_campaign=renewal-reminder/);
  assert.equal(year.favorites, 2);
});

test("year in songs gives up after the timeout so a claimed reminder still goes out", async () => {
  const year = await yearInSongs("u1", { db: fakeDb({}), loadIndex: () => new Promise(() => {}), timeoutMs: 20 });
  assert.equal(year, null);
});

test("year in songs returns null (plain reminder) when the index can't load", async () => {
  const year = await yearInSongs("u1", { db: fakeDb({}), loadIndex: async () => { throw new Error("offline"); } });
  assert.equal(year, null);
});

test("year-in-songs email names the songs, the favorites and both plans", () => {
  const email = renderRenewalYearInSongs({
    name: "Devi <b>",
    daysLeft: 7,
    validUntil: "December 13, 2026",
    year: { songs: [{ title: "Sri Rama (Sanskrit)", url: "https://sing.withamma.com/pdf/vol4-77/3/sri" }, { title: "Amma Amma" }], favorites: 12 },
  });
  assert.match(email.subject, /^Keep singing Sri Rama \(Sanskrit\): a week left/);
  assert.match(email.html, /Devi &lt;b&gt;/);
  assert.match(email.html, /The 2 bhajans you sang most/);
  assert.match(email.html, /saved 12 favorites/);
  assert.match(email.html, /Renew 1 year · \$10/);
  assert.match(email.html, /Renew 5 years · \$40 \(\$8 a year\)/);
  assert.match(email.html, /<strong>December 13, 2026<\/strong>/);
  assert.match(email.text, /- 5 years, \$40 \(\$8 a year\): https:\/\/sing\.withamma\.com\/pay\?.*utm_content=plan-5y/);
  assert.match(email.text, /ends in 7 days, on December 13, 2026/);
});

test("year-in-songs email falls back to null with nothing personal, and handles favorites only", () => {
  assert.equal(renderRenewalYearInSongs({ daysLeft: 7, validUntil: "x", year: { songs: [], favorites: 0 } }), null);
  const favOnly = renderRenewalYearInSongs({ daysLeft: 1, validUntil: "December 7, 2026", year: { songs: [], favorites: 1 } });
  assert.match(favOnly.subject, /^Keep your favorite: your access ends tomorrow/);
  assert.match(favOnly.text, /saved 1 favorite\./);
});

// With the switch on, the whole job: who gets the new copy, and what happens when the lookup hangs.
const indexResponse = { ok: true, json: async () => [{ n: "sri rama (sanskrit)", l: ["vol4-77"] }] };
const yearUid = (want) => {
  for (let i = 0; i < 200; i += 1) if (reminderVariant(`u${i}`, EXPIRES, true) === want) return `u${i}`;
  throw new Error("no uid");
};
const EXPIRES = Date.parse("2030-01-08T00:00:00Z");

test("switch on: a member with views gets the year-in-songs copy, recorded as 'year'", async () => {
  const realNow = Date.now;
  Date.now = () => EXPIRES - 6.5 * DAY;
  try {
    const uid = yearUid("year");
    const job = loadReminderJob({ yearInSongs: true, fetchImpl: async () => indexResponse });
    job.write(`paid/${uid}/expiresOn`, EXPIRES);
    job.write(`songViews/${uid}/sri rama (sanskrit)`, 4);
    await job.run();
    assert.deepEqual(job.emails, [`${uid}@example.com`]);
    assert.equal(job.years[0].songs[0].title, "Sri Rama (Sanskrit)");
    assert.equal(job.tree.messages[uid].reminders[`${EXPIRES}_7d`].variant, "year");
  } finally {
    Date.now = realNow;
  }
});

test("switch on: a hung lookup still sends one plain reminder and keeps the claim", async () => {
  const realNow = Date.now;
  Date.now = () => EXPIRES - 6.5 * DAY;
  try {
    const uid = yearUid("year");
    // The index fetch never answers; the job gives up after its timeout (8 s).
    const job = loadReminderJob({ yearInSongs: true, fetchImpl: (url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))) });
    job.write(`paid/${uid}/expiresOn`, EXPIRES);
    await job.run();
    assert.deepEqual(job.emails, [`${uid}@example.com`]);
    assert.equal(job.years[0], null, "plain copy");
    const record = job.tree.messages[uid].reminders[`${EXPIRES}_7d`];
    assert.equal(record.variant, "year-error");
    assert.ok(record.email, "claim kept, so no resend");
    await job.run();
    assert.equal(job.emails.length, 1, "not sent twice");
  } finally {
    Date.now = realNow;
  }
});

test("switch on: after one hung lookup the rest of the run skips lookups", async () => {
  const realNow = Date.now;
  Date.now = () => EXPIRES - 6.5 * DAY;
  try {
    const uids = [];
    for (let i = 0; uids.length < 3; i += 1) if (reminderVariant(`u${i}`, EXPIRES, true) === "year") uids.push(`u${i}`);
    let fetched = 0;
    const job = loadReminderJob({
      yearInSongs: true,
      fetchImpl: (url, { signal }) => (fetched += 1, new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))))),
    });
    for (const uid of uids) job.write(`paid/${uid}/expiresOn`, EXPIRES);
    const started = realNow();
    await job.run();
    assert.equal(fetched, 1, "only the first member waits on the lookup");
    assert.ok(realNow() - started < 12000, "one timeout, not one per member");
    assert.deepEqual(job.emails.sort(), uids.map((u) => `${u}@example.com`).sort());
    for (const uid of uids) assert.equal(job.tree.messages[uid].reminders[`${EXPIRES}_7d`].variant, "year-error");
  } finally {
    Date.now = realNow;
  }
});

test("switch on: the holdout gets the plain copy without any lookup", async () => {
  const realNow = Date.now;
  Date.now = () => EXPIRES - 0.5 * DAY;
  try {
    const uid = yearUid("holdout");
    let fetched = 0;
    const job = loadReminderJob({ yearInSongs: true, fetchImpl: async () => (fetched += 1, indexResponse) });
    job.write(`paid/${uid}/expiresOn`, EXPIRES);
    await job.run();
    assert.equal(job.years[0], null);
    assert.equal(fetched, 0);
    assert.equal(job.tree.messages[uid].reminders[`${EXPIRES}_1d`].variant, "holdout");
  } finally {
    Date.now = realNow;
  }
});
