// @vitest-environment node
import { describe, expect, test } from 'vitest';
import crypto from 'node:crypto';
import { handle } from '../src/index.js';

// Two machines whose HWIDs collide (same first 8 hex) but whose full ids differ: the grind attack.
const DEVICE = 'a'.repeat(64);
const SPOOFED = `${'a'.repeat(8)}${'b'.repeat(56)}`;

const vendor = crypto.generateKeyPairSync('ed25519');
const PUBLIC_KEY = vendor.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function licenceFor(device) {
  const payload = Buffer.alloc(9);
  payload.writeUInt8(1, 0);
  Buffer.from(device.slice(0, 8), 'hex').copy(payload, 1);
  payload.writeUInt32BE(4_000_000_000, 5);
  const signature = crypto.sign(null, Buffer.concat([Buffer.from('foxcloud-license-v1:'), payload]), vendor.privateKey);
  return `FOX1-${base32Encode(Buffer.concat([payload, signature]))}`;
}

function fakeD1() {
  const claims = new Map();
  return {
    claims,
    prepare(sql) {
      return {
        bind: (...a) => ({
          first: async () => {
            if (sql.includes('FROM devices')) return { first_seen: 1 };
            if (sql.includes('FROM license_claims')) return claims.has(a[0]) ? { device_id: claims.get(a[0]) } : null;
            return null;
          },
          run: async () => {
            if (sql.includes('INTO license_claims') && !claims.has(a[0])) claims.set(a[0], a[1]);
            return {};
          },
        }),
      };
    },
  };
}

const env = () => ({ DB: fakeD1(), LICENSE_PUBLIC_KEY: PUBLIC_KEY });
const activate = (device, licence) => new Request('https://x.workers.dev/api/license/activate', {
  method: 'POST',
  headers: { Authorization: `Bearer ${licence}` },
  body: JSON.stringify({ device }),
});

describe('one licence, one device', () => {
  test('the first device activates and may activate again', async () => {
    const e = env();
    const key = licenceFor(DEVICE);
    expect((await handle(activate(DEVICE, key), e, 10)).status).toBe(200);
    expect((await handle(activate(DEVICE, key), e, 11)).status).toBe(200);
  });

  test('a second device with the same HWID prefix is refused', async () => {
    const e = env();
    const key = licenceFor(DEVICE);
    await handle(activate(DEVICE, key), e, 10);
    const res = await handle(activate(SPOOFED, key), e, 11);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/another device/);
  });

  test('a key signed for a different HWID never gets claimed', async () => {
    const e = env();
    const res = await handle(activate('c'.repeat(64), licenceFor(DEVICE)), e, 10);
    expect(res.status).toBe(403);
    expect(e.DB.claims.size).toBe(0);
  });

  test('a forged key is refused', async () => {
    const forged = `${licenceFor(DEVICE).slice(0, -4)}AAAA`;
    expect((await handle(activate(DEVICE, forged), env(), 10)).status).toBe(403);
  });

  test('syncing with a key another device already holds is refused too', async () => {
    const e = env();
    const key = licenceFor(DEVICE);
    await handle(activate(DEVICE, key), e, 10);
    const res = await handle(new Request(`https://x.workers.dev/api/sync/customers?device=${SPOOFED}&since=0`, {
      headers: { Authorization: `Bearer ${key}` },
    }), e, 11);
    expect(res.status).toBe(409);
  });
});
