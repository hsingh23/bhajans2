// Checks the /paid, /admin, /beta, /confirmBeta and /confirmPayment rules in
// database.rules.json on the local Database emulator: each account reads only
// its own row, beta signups write only their own row, and confirmPayment is shut.
//   bun run test:rules   (needs Java; never touches production)

import { initializeApp, deleteApp } from "firebase/app";
import { getDatabase, connectDatabaseEmulator, ref, set, get } from "firebase/database";
const [host, port] = process.env.FIREBASE_DATABASE_EMULATOR_HOST.split(":");
const ns = "demo-bhajans-default-rtdb";
let n = 0;
const as = (uid) => {
  const app = initializeApp({ projectId: "demo-bhajans", databaseURL: `http://${host}:${port}?ns=${ns}` }, `r${n++}`);
  const db = getDatabase(app);
  connectDatabaseEmulator(db, host, Number(port), uid ? { mockUserToken: { user_id: uid, sub: uid } } : undefined);
  return { app, db };
};
// Seed rows as the emulator owner, which skips the rules.
const seed = async (path, value) => {
  const res = await fetch(`http://${host}:${port}/${path}.json?ns=${ns}`, {
    method: "PUT",
    headers: { Authorization: "Bearer owner" },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`seed ${path}: ${res.status}`);
};
await seed("admin/boss", "1");
await seed("admin/a", "0");
await seed("paid/a", { expiresOn: 4102444800000, orderID: "o-1", value: 10 });
await seed("paid/b", { expiresOn: 4102444800000, orderID: "o-2", value: 40 });
await seed("beta/a", true);
await seed("confirmBeta/a", { email: "a@example.com", name: "A", signupDate: 1 });
await seed("confirmPayment/a", { x: 1 });

const results = [];
const check = async (label, expectOk, fn) => {
  let ok = true;
  try {
    await fn();
  } catch {
    ok = false;
  }
  results.push(`${ok === expectOk ? "PASS" : "FAIL"} ${label}: ${ok ? "allowed" : "denied"}`);
};
const a = as("a"), b = as("b"), boss = as("boss"), anon = as(null);
const read = (who, path) => get(ref(who.db, path));
const readValue = async (who, path, expected) => {
  const value = (await read(who, path)).val();
  if (JSON.stringify(value) !== JSON.stringify(expected)) throw new Error(`got ${JSON.stringify(value)}`);
};

// What the app reads (src/firebase.js, src/Admin.jsx, src/util.jsx, src/Login.jsx, src/Beta.jsx).
await check("A reads own paid/a/expiresOn", true, () => readValue(a, "paid/a/expiresOn", 4102444800000));
await check("A reads own admin/a", true, () => readValue(a, "admin/a", "0"));
await check("A reads own beta/a", true, () => readValue(a, "beta/a", true));
await check("A reads own confirmBeta/a", true, () => readValue(a, "confirmBeta/a/name", "A"));
await check("B reads own paid/b", true, () => readValue(b, "paid/b/value", 40));
await check("B reads own (empty) admin/b", true, () => readValue(b, "admin/b", null));
await check("B writes own confirmBeta/b", true, () => set(ref(b.db, "confirmBeta/b"), { email: "b@example.com", name: "B", signupDate: 2 }));

// Other people's rows and whole nodes.
await check("B reads paid/a", false, () => read(b, "paid/a"));
await check("B reads paid/a/expiresOn", false, () => read(b, "paid/a/expiresOn"));
await check("B reads admin/a", false, () => read(b, "admin/a"));
await check("B reads admin/boss", false, () => read(b, "admin/boss"));
await check("B reads beta/a", false, () => read(b, "beta/a"));
await check("B reads confirmBeta/a", false, () => read(b, "confirmBeta/a"));
await check("B reads the /paid root", false, () => read(b, "paid"));
await check("B reads the /admin root", false, () => read(b, "admin"));
await check("B reads the /confirmBeta root", false, () => read(b, "confirmBeta"));
await check("B writes the /confirmBeta root", false, () => set(ref(b.db, "confirmBeta"), null));
await check("B writes confirmBeta/a", false, () => set(ref(b.db, "confirmBeta/a"), { email: "x" }));
await check("B reads confirmPayment/a", false, () => read(b, "confirmPayment/a"));
await check("A reads own confirmPayment/a", false, () => read(a, "confirmPayment/a"));
await check("A writes confirmPayment/a", false, () => set(ref(a.db, "confirmPayment/a"), { x: 2 }));
await check("B writes own paid/b", false, () => set(ref(b.db, "paid/b/expiresOn"), 9));
await check("signed out reads paid/a", false, () => read(anon, "paid/a"));
await check("signed out writes confirmBeta/a", false, () => set(ref(anon.db, "confirmBeta/a"), { x: 1 }));

// Admins still grant access by writing paid rows.
await check("admin writes paid/c", true, () => set(ref(boss.db, "paid/c"), { expiresOn: 1, manual: true }));
await check("admin writes beta/c", true, () => set(ref(boss.db, "beta/c"), true));

console.log(results.join("\n"));
for (const x of [a, b, boss, anon]) await deleteApp(x.app);
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
