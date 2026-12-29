// @ts-nocheck
import { describe, it, expect, afterEach } from 'vitest';
import { getNext } from './util';

const at = (next) => window.history.pushState({}, '', `/login?next=${encodeURIComponent(next)}`);

describe('getNext', () => {
  afterEach(() => window.history.pushState({}, '', '/'));

  it('returns the page exactly as it was asked for, encoded song name and page number included', () => {
    const page = '/pdf/vol1-10/7/where%20can%20i%20go%3F?page=12';
    at(page);
    expect(getNext()).toBe(page);
  });

  it('sends anything outside this site to the home page', () => {
    for (const next of ['https://example.com/', '//example.com', 'javascript:alert(1)']) {
      at(next);
      expect(getNext()).toBe('/');
    }
  });
});
