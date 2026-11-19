/**
 * foxcloud POS - vendor tool. Frees a licence key that the server pinned to a device, so the shop
 * can activate it on a replacement PC. Run it only after the old PC is retired.
 *
 *   node scripts/free-license.js <HWID>     the 8-hex machine code the customer reads out
 *   node scripts/free-license.js <DEVICE>   or the full 64-hex device id
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const id = String(process.argv[2] || '').trim().toLowerCase();
// Hex only, so the value is safe to put in the SQL below.
if (!/^[0-9a-f]{8}([0-9a-f]{56})?$/.test(id)) {
  console.log('الاستخدام: node scripts/free-license.js <HWID 8 خانات | رقم الجهاز 64 خانة>');
  process.exit(id ? 1 : 0);
}

const sql = `DELETE FROM license_claims WHERE device_id LIKE '${id}%'`;
const result = spawnSync('npx', ['wrangler', 'd1', 'execute', 'foxcloud-license', '--remote', '--command', sql], {
  cwd: path.join(__dirname, '..', 'license-server'),
  stdio: 'inherit',
  shell: true,
});
if (result.status !== 0) {
  console.error('❌ فشل تحرير المفتاح');
  process.exit(result.status || 1);
}
console.log(`✅ اتحرر أي مفتاح كان مربوط بالجهاز ${id}. العميل يقدر يفعّل على جهازه الجديد.`);
