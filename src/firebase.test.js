// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const fake = vi.hoisted(() => ({ rows: {}, reads: [], hang: false }));

vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => () => {} }));
vi.mock('firebase/auth', () => ({
  initializeAuth: () => ({ currentUser: { uid: 'u1' } }),
  onAuthStateChanged: () => () => {},
}));
vi.mock('firebase/database', () => ({
  getDatabase: () => ({}),
  ref: (_db, path) => path,
  get: (path) => {
    fake.reads.push(path);
    return fake.hang ? new Promise(() => {}) : Promise.resolve({ val: () => fake.rows[path] ?? null });
  },
  set: vi.fn(),
  remove: vi.fn(),
}));

import { syncUserData } from './firebase';

const EXPIRES = String(Date.UTC(2030, 0, 1));

describe('syncUserData', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.clear();
    Object.assign(fake, { rows: {}, reads: [], hang: false });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps what it knew when the database is too slow to answer', async () => {
    Object.assign(localStorage, { expiresOn: EXPIRES, offlineValidUntil: EXPIRES, presenter: 'true' });
    fake.hang = true;
    const sync = syncUserData();
    await vi.advanceTimersByTimeAsync(5000);

    expect((await sync).expiresOn).toBe(EXPIRES);
    expect(localStorage.expiresOn).toBe(EXPIRES);
    expect(localStorage.offlineValidUntil).toBe(EXPIRES);
    expect(localStorage.presenter).toBe('true');
  });

  it('tells a slow read apart from an account with no subscription', async () => {
    expect((await syncUserData()).expiresOn).toBeNull();

    fake.hang = true;
    const sync = syncUserData();
    await vi.advanceTimersByTimeAsync(5000);
    expect((await sync).expiresOn).toBeUndefined();
  });

  it("re-reads the signed-in account when the connection comes back", async () => {
    fake.rows['paid/u1/expiresOn'] = Number(EXPIRES);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);

    expect(fake.reads).toContain('paid/u1/expiresOn');
    expect(localStorage.expiresOn).toBe(EXPIRES);
  });
});
