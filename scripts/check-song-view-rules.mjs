// Checks the songViews rules in database.rules.json on the local Database emulator:
// an account can add exactly 1 to its own counts and nothing else.
//   bun run test:rules   (needs Java; never touches production)

import { initializeApp, deleteApp } from "firebase/app";
import { getDatabase, connectDatabaseEmulator, ref, set, get, increment } from "firebase/database";
const [host, port] = process.env.FIREBASE_DATABASE_EMULATOR_HOST.split(":");
let n = 0;
const as = (uid) => {
  const app = initializeApp({ projectId: "demo-bhajans", databaseURL: `http://${host}:${port}?ns=demo-bhajans-default-rtdb` }, `a${n++}`);
  const db = getDatabase(app);
  connectDatabaseEmulator(db, host, Number(port), uid ? { mockUserToken: { user_id: uid, sub: uid } } : undefined);
  return { app, db };
};
const results = [];
const check = async (label, expectOk, fn) => {
  let ok = true; try { await fn(); } catch { ok = false; }
  results.push(`${ok === expectOk ? "PASS" : "FAIL"} ${label}: ${ok ? "allowed" : "denied"}`);
};
const u1 = as("u1"), u2 = as("u2"), anon = as(null);
const key = "kanna%2E%2E%2E un ninaivil (tamil)";
await check("u1 first view (increment)", true, () => set(ref(u1.db, `songViews/u1/${key}`), increment(1)));
await check("u1 second view (increment)", true, () => set(ref(u1.db, `songViews/u1/${key}`), increment(1)));
await check("u1 reads own count", true, async () => { const v = (await get(ref(u1.db, `songViews/u1/${key}`))).val(); if (v !== 2) throw new Error(String(v)); });
await check("u1 jumps count to 50", false, () => set(ref(u1.db, `songViews/u1/${key}`), 50));
await check("u1 writes a string", false, () => set(ref(u1.db, `songViews/u1/x`), "1"));
await check("u1 sets the whole node", false, () => set(ref(u1.db, `songViews/u1`), { a: 9 }));
await check("u2 writes u1's count", false, () => set(ref(u2.db, `songViews/u1/${key}`), increment(1)));
await check("u2 reads u1's counts", false, () => get(ref(u2.db, `songViews/u1`)));
await check("signed out writes", false, () => set(ref(anon.db, `songViews/u1/y`), increment(1)));
await check("u1 deletes own count", true, () => set(ref(u1.db, `songViews/u1/${key}`), null));
console.log(results.join("\n"));
for (const x of [u1, u2, anon]) await deleteApp(x.app);
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
