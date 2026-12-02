// An in-memory stand-in for the license server's legal-key routes (license-server/src/index.js, covered by its own test),
// installed as global.fetch so the desktop code talks to it exactly as it would to the real one.
function installFakeLegalKeyServer() {
  const keys = new Map();
  const state = { offline: false, calls: [], keys };

  global.fetch = jest.fn(async (url, options = {}) => {
    state.calls.push(`${options.method} ${new URL(url).pathname}`);
    if (state.offline) throw new TypeError('fetch failed');
    const { pathname } = new URL(url);
    const body = options.body ? JSON.parse(options.body) : {};
    const reply = (status, data) => ({ ok: status < 300, status, json: async () => data });

    const m = pathname.match(/^\/api\/legal-key\/([0-9a-f]{16})(\/redeem)?$/);
    if (!m) return reply(404, {});
    const row = keys.get(m[1]);
    if (!m[2]) {
      if (!row) keys.set(m[1], { share: body.share, device: body.device, released: false });
      const now = keys.get(m[1]);
      return now.device === body.device ? reply(200, { ok: true, share: now.share }) : reply(409, { error: 'already_registered' });
    }
    if (!row) return reply(404, { error: 'not found' });
    if (row.device === body.device) return reply(200, { ok: true, share: row.share });
    if (!row.released) return reply(403, { error: 'not_released' });
    Object.assign(row, { device: body.device, released: false });
    return reply(200, { ok: true, share: row.share });
  });

  state.release = (keyId) => { keys.get(keyId).released = true; };
  return state;
}

module.exports = { installFakeLegalKeyServer };
