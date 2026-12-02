// Talks to the license server about the share of the law firm's recovery code (license-server: legalKeyRoutes).
// Fails closed: with no internet there is no new key, no recovery code and no takeover on another PC.
const legalKey = require('../security/legalKey');

class LegalCloudError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'LegalCloudError';
    this.code = code;
  }
}

function baseUrl() {
  const { getTimeEndpoint } = require('./licenseClock.service');
  const endpoint = getTimeEndpoint();
  if (!endpoint) throw new LegalCloudError('حفظ مفتاح الاسترداد محتاج خادم الترخيص (FOX_LICENSE_TIME_URL) متظبط', 'NO_SERVER');
  return new URL(endpoint).origin;
}

async function send(pathname, method, body) {
  const base = baseUrl();
  let res;
  try {
    res = await fetch(`${base}${pathname}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: require('../security/deviceId').getDeviceId(), ...body }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new LegalCloudError('الخطوة دي محتاجة إنترنت للتحقق من خادم الترخيص. اتأكد من الاتصال وحاول تاني', 'OFFLINE');
  }
  const answer = await res.json().catch(() => ({}));
  if (res.ok) return answer;
  if (res.status === 409) throw new LegalCloudError('مفتاح الاسترداد ده مسجّل على جهاز تاني. مش ممكن يتسجّل على أكتر من جهاز', 'ALREADY_REGISTERED');
  if (res.status === 403 && answer.error === 'not_released') {
    throw new LegalCloudError('نقل المفتاح لجهاز جديد بيتم مرة واحدة وبموافقة الدعم الفني. اتواصل معاهم وابعتلهم كود الجهاز', 'NOT_RELEASED');
  }
  if (res.status === 403) throw new LegalCloudError('الجهاز ده مش معروف لخادم الترخيص. فعّل البرنامج الأول', 'UNKNOWN_DEVICE');
  if (res.status === 404) throw new LegalCloudError('المفتاح ده مش متسجّل عندنا', 'NOT_FOUND');
  throw new LegalCloudError(`تعذر الاتصال بخادم الترخيص (${res.status})`, 'SERVER');
}

/** Registers this PC as the holder of its key and keeps the server's share. Does nothing when already registered. */
async function enroll() {
  if (legalKey.getShare()) return { enrolled: true, already: true };
  const candidate = require('node:crypto').randomBytes(32).toString('hex');
  const answer = await send(`/api/legal-key/${legalKey.getKeyId()}`, 'PUT', { share: candidate });
  legalKey.setShare(answer.share);
  return { enrolled: true, already: false };
}

/** The share of a key this PC does not hold. Works once, for one PC, after the vendor released the key. */
async function redeemShare(keyId) {
  const answer = await send(`/api/legal-key/${keyId}/redeem`, 'POST', {});
  return answer.share;
}

module.exports = { enroll, redeemShare, LegalCloudError };
