// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { handle } from '../src/index.js';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const STRANGER = 'd'.repeat(64);
const KEY_ID = '0123456789abcdef';
const SHARE = '5'.repeat(64);
const OTHER_SHARE = '6'.repeat(64);

// Minimal D1 stand-in for the legal_keys queries.
function fakeD1() {
  const keys = new Map();
  const known = new Set([A, B, C]);
  return {
    keys,
    prepare(sql) {
      return {
        bind: (...a) => ({
          first: async () => {
            if (sql.includes('FROM devices')) return known.has(a[0]) ? { first_seen: 1 } : null;
            if (sql.includes('FROM legal_keys')) return keys.get(a[0]) ? { ...keys.get(a[0]) } : null;
            return null;
          },
          run: async () => {
            if (sql.startsWith('INSERT OR IGNORE INTO legal_keys')) {
              if (keys.has(a[0])) return { meta: { changes: 0 } };
              keys.set(a[0], { share: a[1], device_id: a[2], registered_at: a[3], released: 0 });
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith('UPDATE legal_keys SET released = 1')) {
              const row = keys.get(a[0]);
              if (!row) return { meta: { changes: 0 } };
              row.released = 1;
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith('UPDATE legal_keys SET device_id')) {
              const row = keys.get(a[2]);
              if (!row || row.released !== 1) return { meta: { changes: 0 } };
              Object.assign(row, { device_id: a[0], released: 0, redeemed_at: a[1] });
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          },
        }),
      };
    },
  };
}

const call = (path, body, method = 'POST', headers = {}) => new Request(`https://x.workers.dev${path}`, { method, headers, body: JSON.stringify(body) });
const register = (device, share = SHARE) => call(`/api/legal-key/${KEY_ID}`, { device, share }, 'PUT');
const redeem = (device) => call(`/api/legal-key/${KEY_ID}/redeem`, { device });
const release = (token) => call(`/api/admin/legal-key/${KEY_ID}/release`, {}, 'POST', token ? { Authorization: `Bearer ${token}` } : {});

describe('legal key shares', () => {
  test('the first PC holds the key, the same PC may register again and gets the server copy of the share', async () => {
    const env = { DB: fakeD1(), ADMIN_TOKEN: 'secret' };
    expect((await handle(register(A), env, 1)).status).toBe(200);
    const again = await (await handle(register(A, OTHER_SHARE), env, 2)).json();
    expect(again.share).toBe(SHARE);
  });

  test('another PC cannot take over the key by registering it', async () => {
    const env = { DB: fakeD1(), ADMIN_TOKEN: 'secret' };
    await handle(register(A), env, 1);
    const res = await handle(register(B), env, 2);
    expect(res.status).toBe(409);
    expect(env.DB.keys.get(KEY_ID).device_id).toBe(A);
  });

  test('the holder gets its share; a new PC is refused until the vendor releases the key', async () => {
    const env = { DB: fakeD1(), ADMIN_TOKEN: 'secret' };
    await handle(register(A), env, 1);
    expect((await (await handle(redeem(A), env, 2)).json()).share).toBe(SHARE);
    const refused = await handle(redeem(B), env, 3);
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toBe('not_released');
  });

  test('a release works once, for one new PC: it takes the key and a second PC is refused', async () => {
    const env = { DB: fakeD1(), ADMIN_TOKEN: 'secret' };
    await handle(register(A), env, 1);
    expect((await handle(release('secret'), env, 2)).status).toBe(200);

    const taken = await handle(redeem(B), env, 3);
    expect(taken.status).toBe(200);
    expect((await taken.json()).share).toBe(SHARE);
    expect(env.DB.keys.get(KEY_ID)).toMatchObject({ device_id: B, released: 0 });

    expect((await handle(redeem(C), env, 4)).status).toBe(403); // spent
    expect((await handle(redeem(B), env, 5)).status).toBe(200); // B can retry its own restore
    expect((await handle(redeem(A), env, 6)).status).toBe(403); // the old PC no longer holds it
  });

  test('only the vendor token releases a key', async () => {
    const env = { DB: fakeD1(), ADMIN_TOKEN: 'secret' };
    await handle(register(A), env, 1);
    expect((await handle(release(), env, 2)).status).toBe(403);
    expect((await handle(release('wrong'), env, 2)).status).toBe(403);
    expect((await handle(release('secret'), { DB: env.DB }, 2)).status).toBe(403); // no token configured: nobody can release
    expect(env.DB.keys.get(KEY_ID).released).toBe(0);
  });

  test('unknown devices, bad ids and unregistered keys are refused', async () => {
    const env = { DB: fakeD1(), ADMIN_TOKEN: 'secret' };
    expect((await handle(register(STRANGER), env, 1)).status).toBe(403);
    expect((await handle(call('/api/legal-key/nothex/redeem', { device: A }), env, 1)).status).toBe(400);
    expect((await handle(redeem(A), env, 1)).status).toBe(404);
    expect((await handle(call(`/api/legal-key/${KEY_ID}`, { device: A, share: 'short' }, 'PUT'), env, 1)).status).toBe(400);
  });
});
