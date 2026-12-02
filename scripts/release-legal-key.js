#!/usr/bin/env node
// Vendor tool: lets ONE new PC take over a law firm's recovery key (after the owner proved the old PC is gone).
//   LICENSE_SERVER_URL=https://foxcloud-license.<you>.workers.dev LICENSE_ADMIN_TOKEN=... node scripts/release-legal-key.js <keyId>
// keyId = the 16 hex characters in the `legal.json` next to the customer's backup. The release is spent by the first PC that uses it.
const keyId = process.argv[2];
const base = process.env.LICENSE_SERVER_URL;
const token = process.env.LICENSE_ADMIN_TOKEN;

if (!/^[0-9a-f]{16}$/.test(keyId || '') || !base || !token) {
  console.error('usage: LICENSE_SERVER_URL=... LICENSE_ADMIN_TOKEN=... node scripts/release-legal-key.js <16-hex keyId>');
  process.exit(2);
}

fetch(`${new URL(base).origin}/api/admin/legal-key/${keyId}/release`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
  .then(async (res) => {
    console.log(res.status, await res.text());
    process.exit(res.ok ? 0 : 1);
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
