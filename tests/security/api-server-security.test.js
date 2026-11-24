const http = require('node:http');
const app = require('../../api-server');

describe('api-server.js Production & JWT Security Tests', () => {
  let server;
  let baseUrl;

  beforeAll((done) => {
    // Start on ephemeral port for testing
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      done();
    });
  });

  afterAll(async () => {
    try {
      const resilienceService = require('../../electron/services/resilience.service');
      await resilienceService.shutdownSystemBackbone();
    } catch {}
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('rejects unauthenticated GET to / with 401 Unauthorized', async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('رمز الدخول');
  });

  it('rejects unauthenticated GET to /api with 401 Unauthorized', async () => {
    const res = await fetch(`${baseUrl}/api`);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('رمز الدخول');
  });

  it('rejects unauthenticated GET to /api/system/health with 401 Unauthorized', async () => {
    const res = await fetch(`${baseUrl}/api/system/health`);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('رمز الدخول');
  });

  it('allows GET to /api/csrf-token without Bearer token', async () => {
    const res = await fetch(`${baseUrl}/api/csrf-token`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('csrfToken');
  });

  it('strictly validates Bearer token on protected routes', async () => {
    const res = await fetch(`${baseUrl}/api/reports`, {
      headers: {
        Authorization: 'Bearer invalid-token-xyz',
      },
    });
    expect(res.status).toBe(401);
  });

  it('exits with status 1 and blocks port binding when executed directly in NODE_ENV=production', () => {
    const { spawnSync } = require('node:child_process');
    const result = spawnSync(process.execPath, ['api-server.js'], {
      env: { ...process.env, NODE_ENV: 'production' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('[SECURITY ERROR]');
    expect(result.stderr).toContain('Port 5000/5001 is closed in production');
  });
});
