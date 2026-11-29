const { logWarn } = require('./logger.service');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { verifyTimeResponse } = require('../security/licenseSigning');
const { getDeviceId } = require('../security/deviceId');

const CONFIG_PATH = path.resolve(__dirname, '..', '..', 'license-time.config.json');
// Within one run the monotonic clock is trusted, so the server is asked only
// every 15 minutes (keeps each cashier at ~100 requests a day).
const CACHE_DURATION_MS = 15 * 60_000;
// After a failed check the server is not asked again for this long: offline, every IPC call and timer
// would otherwise wait up to 5 s on a dead connection (wifi up, no internet).
const RETRY_AFTER_FAILURE_MS = 60_000;
// How long the shop may keep selling without reaching the time server,
// counted from the last successful check.
const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
const CLOCK_TOLERANCE_MS = 60_000;
const LAST_SEEN_WRITE_INTERVAL_MS = 60_000;

// Settings keys (listed in PROTECTED_KEYS so the settings screen can neither
// read nor overwrite them).
const ANCHOR_SERVER_KEY = 'license_time_anchor_server';
const ANCHOR_WALL_KEY = 'license_time_anchor_wall';
const LAST_SEEN_WALL_KEY = 'license_time_last_seen_wall';
// Time the app has actually been running offline since the last check. It comes
// from the monotonic clock, so holding the wall clock still (setting it back a
// few seconds at a time, below the rollback tolerance) cannot stop time.
const RUNTIME_KEY = 'license_time_offline_runtime';
// This machine's first run as recorded by the license server (see license.service).
const SERVER_TRIAL_START_KEY = 'license_server_trial_start';

let cachedTime = null;
let runtimeMark = null;
let pendingRequest = null;
let lastFailure = null; // { at, error } of the last failed server check
let anchorStore = null;

function getAnchorStore() {
  if (!anchorStore) {
    anchorStore = require('../repositories/settings.repository');
  }
  return anchorStore;
}

function readNumber(store, key) {
  const value = Number(store.get(key));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function saveAnchor(serverTime) {
  try {
    const store = getAnchorStore();
    const wallNow = Date.now();
    store.set(ANCHOR_SERVER_KEY, String(Math.round(serverTime)));
    store.set(ANCHOR_WALL_KEY, String(wallNow));
    // A successful check resets the rollback watermark, so a clock that was
    // wrong and then corrected recovers as soon as the shop is back online.
    store.set(LAST_SEEN_WALL_KEY, String(wallNow));
    store.set(RUNTIME_KEY, '0');
    runtimeMark = null;
  } catch (error) {
    logWarn('Failed to persist license time anchor:', error.message);
  }
}

// Estimate trusted time without the network, from the last successful check.
function offlineTrustedNow(networkError) {
  // Same session: the monotonic clock cannot be turned back by the user.
  if (cachedTime) {
    const elapsed = performance.now() - cachedTime.monotonicTime;
    if (elapsed <= OFFLINE_GRACE_MS) {
      return cachedTime.serverTime + elapsed;
    }
  }

  const store = getAnchorStore();
  const anchorServer = readNumber(store, ANCHOR_SERVER_KEY);
  const anchorWall = readNumber(store, ANCHOR_WALL_KEY);
  if (!anchorServer || !anchorWall) {
    throw networkError;
  }

  const wallNow = Date.now();
  const lastSeen = readNumber(store, LAST_SEEN_WALL_KEY) || anchorWall;
  if (wallNow < Math.max(anchorWall, lastSeen) - CLOCK_TOLERANCE_MS) {
    throw new Error('تم إرجاع ساعة الجهاز للخلف. صحّح الوقت أو اتصل بالإنترنت لمتابعة العمل.');
  }

  const monotonicNow = performance.now();
  const savedRuntime = Number(store.get(RUNTIME_KEY)) || 0;
  const runtime = savedRuntime + (runtimeMark == null ? 0 : monotonicNow - runtimeMark);
  const elapsed = Math.max(wallNow - anchorWall, runtime);
  if (elapsed > OFFLINE_GRACE_MS) {
    throw new Error('انتهت مدة العمل بدون إنترنت (7 أيام). اتصل بالإنترنت مرة واحدة للتحقق من الترخيص.');
  }

  if (runtimeMark == null || monotonicNow - runtimeMark >= LAST_SEEN_WRITE_INTERVAL_MS) {
    try {
      store.set(RUNTIME_KEY, String(Math.round(runtime)));
      runtimeMark = monotonicNow;
    } catch (error) {
      logWarn('Failed to persist license offline runtime:', error.message);
    }
  }

  if (wallNow - lastSeen >= LAST_SEEN_WRITE_INTERVAL_MS) {
    try {
      store.set(LAST_SEEN_WALL_KEY, String(wallNow));
    } catch (error) {
      logWarn('Failed to persist license last-seen time:', error.message);
    }
  }

  return anchorServer + elapsed;
}

async function fetchTrustedTimeOrFallback(endpoint) {
  try {
    const { serverTime, trialStart } = await fetchTrustedTime(endpoint);
    lastFailure = null;
    saveAnchor(serverTime);
    try {
      getAnchorStore().set(SERVER_TRIAL_START_KEY, String(trialStart));
    } catch (error) {
      logWarn('Failed to persist server trial start:', error.message);
    }
    return serverTime;
  } catch (error) {
    if (error.code === 'LICENSE_TIME_ROLLBACK') throw error;
    lastFailure = { at: performance.now(), error };
    return offlineTrustedNow(error);
  }
}

function isPackaged() {
  try {
    return require('electron').app?.isPackaged === true;
  } catch {
    return false;
  }
}

function getTimeEndpoint() {
  const packaged = isPackaged();
  let endpoint = packaged ? '' : process.env.FOX_LICENSE_TIME_URL || '';
  if (!endpoint) {
    try {
      endpoint = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')).url || '';
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw new Error(`تعذر قراءة إعداد خادم وقت الترخيص: ${error.message}`);
      }
    }
  }

  endpoint = String(endpoint).trim();
  if (!endpoint && !packaged) return null;
  if (!endpoint) {
    throw new Error('عنوان خادم وقت الترخيص غير مضبوط. أعد بناء التطبيق بعد ضبط FOX_LICENSE_TIME_URL.');
  }

  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new Error('عنوان خادم وقت الترخيص غير صالح');
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('خادم وقت الترخيص يتطلب رابط HTTPS صالحًا دون بيانات دخول أو معاملات إضافية');
  }

  return parsed.toString();
}

async function fetchTrustedTime(endpoint) {
  const device = getDeviceId();
  const nonce = crypto.randomBytes(16).toString('hex');
  const url = new URL(endpoint);
  url.searchParams.set('device', device);
  url.searchParams.set('nonce', nonce);

  const startedAt = performance.now();
  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    throw new Error(`تعذر التحقق من وقت الترخيص عبر الإنترنت: ${error.message}`);
  }

  if (!response.ok) {
    throw new Error(`رفض خادم وقت الترخيص الطلب (${response.status})`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('استجابة خادم وقت الترخيص غير صالحة');
  }

  const serverTime = Date.parse(payload?.utc);
  if (!Number.isFinite(serverTime)) {
    throw new Error('خادم وقت الترخيص لم يُرجع وقت UTC صالحًا');
  }
  // A fake local server or a replayed old answer fails here; the app then
  // falls back to the offline grace period, which is itself limited.
  if (!verifyTimeResponse(payload, device, nonce)) {
    throw new Error('رد خادم وقت الترخيص غير موقّع أو تم التلاعب به');
  }

  const receivedAt = performance.now();
  const roundTripMs = receivedAt - startedAt;
  const estimatedServerTime = serverTime + roundTripMs / 2;
  if (cachedTime) {
    const previousEstimate = cachedTime.serverTime + (startedAt - cachedTime.monotonicTime);
    if (estimatedServerTime < previousEstimate - 60_000) {
      const error = new Error('وقت خادم الترخيص رجع إلى الخلف؛ تم إيقاف العمليات لحماية مدة التجربة');
      error.code = 'LICENSE_TIME_ROLLBACK';
      throw error;
    }
  }

  cachedTime = {
    serverTime: estimatedServerTime,
    monotonicTime: receivedAt,
  };
  return { serverTime: estimatedServerTime, trialStart: payload.trialStart };
}

async function getTrustedNow() {
  const endpoint = getTimeEndpoint();
  if (!endpoint) return Date.now();

  const monotonicNow = performance.now();
  if (cachedTime && monotonicNow - cachedTime.monotonicTime < CACHE_DURATION_MS) {
    return cachedTime.serverTime + (monotonicNow - cachedTime.monotonicTime);
  }

  if (lastFailure && monotonicNow - lastFailure.at < RETRY_AFTER_FAILURE_MS) {
    return offlineTrustedNow(lastFailure.error);
  }

  if (!pendingRequest) {
    pendingRequest = fetchTrustedTimeOrFallback(endpoint).finally(() => {
      pendingRequest = null;
    });
  }
  return pendingRequest;
}

// For the sidebar light: true/false once a server check has run, null when it never ran or no server is configured.
function getReachability() {
  if (lastFailure) return false;
  return cachedTime ? true : null;
}

function resetForTesting() {
  cachedTime = null;
  pendingRequest = null;
  lastFailure = null;
  anchorStore = null;
  runtimeMark = null;
}

function setAnchorStoreForTesting(store) {
  anchorStore = store;
}

// One licence, one device: the server pins the key to the first device that activates it.
// Needs the internet once, at activation. No time server configured (dev builds) means nothing to claim on.
async function claimLicense(key) {
  const endpoint = getTimeEndpoint();
  if (!endpoint) return;
  let response;
  try {
    response = await fetch(endpoint.replace('/api/license/time', '/api/license/activate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${String(key).trim()}` },
      body: JSON.stringify({ device: getDeviceId() }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error('التفعيل محتاج اتصال بالإنترنت لمرة واحدة. اتصل بالنت وجرّب تاني');
  }
  if (response.status === 409) throw new Error('المفتاح ده اتفعّل قبل كده على جهاز تاني. كل مفتاح لجهاز واحد بس، اطلب مفتاح جديد من الدعم الفني');
  if (!response.ok) throw new Error(`رفض خادم الترخيص تفعيل المفتاح (${response.status})`);
}

module.exports = {
  claimLicense,
  getTrustedNow,
  getReachability,
  getTimeEndpoint,
  resetForTesting,
  setAnchorStoreForTesting,
  OFFLINE_GRACE_MS,
};
