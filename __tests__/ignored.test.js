import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_IGNORED_HOSTS, buildIgnoredHosts } from '../lib/ignored.js';

describe('DEFAULT_IGNORED_HOSTS', () => {
  it('is a non-empty array of strings', () => {
    assert.ok(Array.isArray(DEFAULT_IGNORED_HOSTS));
    assert.ok(DEFAULT_IGNORED_HOSTS.length > 0);
    assert.ok(DEFAULT_IGNORED_HOSTS.every((h) => typeof h === 'string'));
  });

  it('includes known high-traffic domains', () => {
    assert.ok(DEFAULT_IGNORED_HOSTS.some((h) => h.includes('github.com')));
    assert.ok(DEFAULT_IGNORED_HOSTS.some((h) => h.includes('twitter.com')));
    assert.ok(DEFAULT_IGNORED_HOSTS.some((h) => h.includes('youtube.com')));
  });
});

describe('buildIgnoredHosts', () => {
  it('returns a Set containing all default hosts', () => {
    const set = buildIgnoredHosts();
    assert.ok(set instanceof Set);
    for (const host of DEFAULT_IGNORED_HOSTS) {
      assert.ok(set.has(host), `expected set to contain ${host}`);
    }
  });

  it('merges additional hosts into the set while keeping defaults', () => {
    const set = buildIgnoredHosts(['example.com', 'test.org']);
    assert.ok(set.has('example.com'));
    assert.ok(set.has('test.org'));
    // Defaults are still present
    assert.ok(set.has('.github.com'));
  });
});
