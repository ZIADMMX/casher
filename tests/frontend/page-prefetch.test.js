import { describe, it, expect, beforeEach, vi } from 'vitest';

const KEY = 'fox.pageTransitions.v1';
const loaded = vi.hoisted(() => []);
vi.mock('../../src/pages/ReportsPage.jsx', () => { loaded.push('reports'); return { default: () => null }; });
vi.mock('../../src/pages/SettingsPage.jsx', () => { loaded.push('settings'); return { default: () => null }; });
vi.mock('../../src/pages/UsersPage.jsx', () => { loaded.push('users'); return { default: () => null }; });
vi.mock('../../src/pages/RolesPage.jsx', () => { loaded.push('roles'); return { default: () => null }; });

describe('pagePrefetch', () => {
  let mod;
  beforeEach(async () => {
    localStorage.clear();
    loaded.length = 0;
    vi.resetModules();
    window.requestIdleCallback = (fn) => fn();
    mod = await import('../../src/lib/pagePrefetch.js');
  });

  it('records transitions and ignores self/empty ones', () => {
    mod.recordTransition('pos', 'reports');
    mod.recordTransition('pos', 'reports');
    mod.recordTransition('pos', 'pos');
    mod.recordTransition(null, 'pos');
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual({ pos: { reports: 2 } });
  });

  it('survives corrupt storage', () => {
    localStorage.setItem(KEY, '{bad');
    expect(() => mod.recordTransition('a', 'b')).not.toThrow();
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual({ a: { b: 1 } });
  });

  it('prefetches only the top 3 likely pages, once each', async () => {
    localStorage.setItem(KEY, JSON.stringify({ pos: { reports: 9, settings: 5, users: 4, roles: 1 } }));
    mod.prefetchLikelyNext('pos');
    mod.prefetchLikelyNext('pos');
    await new Promise((r) => setTimeout(r, 100));
    expect(loaded.sort()).toEqual(['reports', 'settings', 'users']);
  });

  it('ignores unknown pages without throwing', () => {
    expect(() => mod.prefetchPage('nope')).not.toThrow();
  });
});
