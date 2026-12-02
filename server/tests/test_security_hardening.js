const assert = require('assert');
const jwt = require('jsonwebtoken');

const { createApp } = require('../src/app');
const { config } = require('../src/config');
const { pool } = require('../src/db');
const {
  createRateLimiter,
  resetAllLimiters,
} = require('../src/middleware/rateLimiter');

async function startTestServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function runSecurityTests() {
  console.log('🛡️  Running SyncTone Security Hardening Tests...');

  const prevNodeEnv = process.env.NODE_ENV;
  const prevDisableLimit = process.env.SYNCTONE_DISABLE_RATE_LIMIT;
  delete process.env.SYNCTONE_DISABLE_RATE_LIMIT;
  resetAllLimiters();

  const app = createApp();
  const { server, baseUrl } = await startTestServer(app);
  const origPoolQuery = pool.query.bind(pool);

  const testUser = {
    id: '11111111-1111-4111-8111-111111111111',
    username: 'security_tester',
    email: 'security@example.com',
    role: 'writer',
  };
  const validHs256Token = jwt.sign(testUser, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });

  try {
    // 1. Security Headers & X-Powered-By Removal
    {
      const res = await fetch(`${baseUrl}/api/health`, {
        headers: { 'X-Forwarded-Proto': 'https' },
      });
      assert.strictEqual(res.headers.get('x-powered-by'), null, 'X-Powered-By must be disabled');
      assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
      assert.strictEqual(res.headers.get('x-frame-options'), 'DENY');
      assert.strictEqual(res.headers.get('x-dns-prefetch-control'), 'off');
      assert.strictEqual(res.headers.get('x-permitted-cross-domain-policies'), 'none');
      assert.strictEqual(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.strictEqual(
        res.headers.get('permissions-policy'),
        'camera=(), microphone=(), geolocation=()'
      );
      assert.strictEqual(
        res.headers.get('cross-origin-opener-policy'),
        'same-origin-allow-popups'
      );
      assert(
        String(res.headers.get('strict-transport-security') || '').includes('max-age=31536000'),
        'Strict-Transport-Security must be set on HTTPS requests'
      );
      console.log('  ✔ [1/7] Security response headers & X-Powered-By disabled verified');
    }

    // 2. Scoped JSON Payload Limits (>2MB rejected outside upload routes)
    {
      const oversizedBody = JSON.stringify({
        email: 'user@example.com',
        password: 'x'.repeat(2 * 1024 * 1024 + 4096),
      });
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversizedBody,
      });
      assert.strictEqual(res.status, 413, 'Payload >2MB on non-upload JSON route must return 413');
      console.log('  ✔ [2/7] Scoped global 2MB JSON body limit enforced (413)');
    }

    // 3. JWT Algorithm Pinning (reject unsigned alg=none & forged non-HS256 tokens)
    {
      const unsignedPayload = Buffer.from(JSON.stringify(testUser)).toString('base64url');
      const unsignedHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const algNoneToken = `${unsignedHeader}.${unsignedPayload}.`;

      const res = await fetch(`${baseUrl}/api/novels`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${algNoneToken}`,
        },
        body: JSON.stringify({ title: 'Should Fail' }),
      });
      assert.strictEqual(res.status, 401, 'alg=none JWT must be rejected with 401');
      console.log('  ✔ [3/7] JWT HS256 algorithm pinning rejects alg=none tokens (401)');
    }

    // 4. Password Length Cap & Display Name Sanitization
    {
      const longPassRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'user@example.com',
          password: 'a'.repeat(129),
        }),
      });
      assert.strictEqual(longPassRes.status, 400, '>128 char password on /auth/login must return 400');

      const regLongPassRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'validuser',
          email: 'validuser@example.com',
          password: 'b'.repeat(129),
        }),
      });
      assert.strictEqual(regLongPassRes.status, 400, '>128 char password on /auth/register must return 400');

      let capturedSqlParams = null;
      pool.query = async (sql, params) => {
        if (typeof sql === 'string' && sql.includes('INSERT INTO users')) {
          capturedSqlParams = params;
          return {
            rows: [
              {
                id: testUser.id,
                username: params[0],
                email: params[1],
                role: params[3],
                created_at: new Date(),
                updated_at: new Date(),
              },
            ],
          };
        }
        return { rows: [] };
      };

      const regCleanRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: '  <script>Alice</script>\x07  ',
          email: 'alice@example.com',
          password: 'password123',
        }),
      });
      assert.strictEqual(regCleanRes.status, 201, 'Valid register must succeed');
      assert(capturedSqlParams, 'INSERT INTO users parameters should be captured');
      assert.strictEqual(
        capturedSqlParams[0],
        'scriptAlice/script',
        'Angle brackets and control chars must be stripped from username'
      );
      const regBody = await regCleanRes.json();
      const decodedToken = jwt.decode(regBody.token, { complete: true });
      assert.strictEqual(decodedToken.header.alg, 'HS256', 'Issued session JWT must use HS256');
      console.log('  ✔ [4/7] Password length cap (<=128) and display-name sanitization verified');
    }

    // 5. Book Upload Extension Allowlist & Cover URL XSS Scheme Validation
    {
      const badExtRes = await fetch(`${baseUrl}/api/novels/parse-file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file_name: 'exploit.sh',
          file_base64: Buffer.from('#!/bin/sh\necho hi').toString('base64'),
        }),
      });
      assert.strictEqual(badExtRes.status, 400, 'Disallowed .sh book extension must return 400');

      for (const dangerousCover of [
        'javascript:alert(1)',
        'vbscript:msgbox(1)',
        'data:text/html,<script>alert(1)</script>',
        '//evil.example/cover.png',
      ]) {
        const badCoverRes = await fetch(`${baseUrl}/api/novels`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validHs256Token}`,
          },
          body: JSON.stringify({
            title: 'Test Cover Validation',
            cover_object: dangerousCover,
          }),
        });
        assert.strictEqual(
          badCoverRes.status,
          400,
          `Dangerous cover URL "${dangerousCover}" must be rejected with 400`
        );
      }
      console.log('  ✔ [5/7] Upload extension allowlist & cover URL scheme guard verified');
    }

    // 6. SSRF Hostname, Credential, CGNAT & IPv6-Mapped Guard in Production
    {
      process.env.NODE_ENV = 'production';
      for (const ssrfUrl of [
        'http://127.0.0.1:11434',
        'http://[::ffff:127.0.0.1]:11434',
        'http://[::ffff:169.254.169.254]/latest/meta-data',
        'http://100.64.0.1:8080',
        'http://user:pass@public.example.com:8080',
      ]) {
        const ssrfRes = await fetch(`${baseUrl}/api/status/parser-config`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validHs256Token}`,
          },
          body: JSON.stringify({
            ollama: { url: ssrfUrl },
          }),
        });
        assert.strictEqual(
          ssrfRes.status,
          400,
          `Disallowed SSRF URL "${ssrfUrl}" must be blocked in production with 400`
        );
      }
      process.env.NODE_ENV = prevNodeEnv || 'test';
      console.log('  ✔ [6/7] IPv4/IPv6-mapped/CGNAT/credential SSRF guards verified');
    }

    // 7. Tiered Sliding-Window Rate Limiter (createRateLimiter + /api/auth/login 429)
    {
      let nextCalls = 0;
      const miniLimiter = createRateLimiter({
        name: 'test-mini',
        windowMs: 60_000,
        max: 2,
        message: 'Too fast!',
      });
      const mockReq = { headers: { 'x-forwarded-for': '203.0.113.10' }, ip: '203.0.113.10' };
      const makeMockRes = () => {
        const hdrs = {};
        let code = 200;
        let payload = null;
        return {
          setHeader: (k, v) => { hdrs[k] = v; },
          status: (s) => ({
            json: (body) => {
              code = s;
              payload = body;
              return { statusCode: code, headers: hdrs, body: payload };
            },
          }),
          getResult: () => ({ statusCode: code, headers: hdrs, body: payload }),
        };
      };

      const r1 = makeMockRes();
      miniLimiter(mockReq, r1, () => { nextCalls++; });
      assert.strictEqual(nextCalls, 1);
      assert.strictEqual(r1.getResult().headers['RateLimit-Remaining'], '1');

      const r2 = makeMockRes();
      miniLimiter(mockReq, r2, () => { nextCalls++; });
      assert.strictEqual(nextCalls, 2);
      assert.strictEqual(r2.getResult().headers['RateLimit-Remaining'], '0');

      const r3 = makeMockRes();
      miniLimiter(mockReq, r3, () => { nextCalls++; });
      assert.strictEqual(nextCalls, 2, '3rd request above max=2 must not call next()');
      assert.strictEqual(r3.getResult().statusCode, 429);
      assert.strictEqual(r3.getResult().body.error, 'Too fast!');
      assert(r3.getResult().headers['Retry-After'], '429 must include Retry-After header');

      resetAllLimiters();
      let got429 = false;
      for (let i = 0; i < 32; i++) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '198.51.100.77',
          },
          body: JSON.stringify({}),
        });
        if (res.status === 429) {
          got429 = true;
          assert(res.headers.get('retry-after'), 'HTTP 429 must include Retry-After header');
          break;
        }
      }
      assert.strictEqual(got429, true, 'authLimiter on /api/auth/login must return 429 after 30 requests');
      console.log('  ✔ [7/7] Sliding-window rate limiters (unit + live /api/auth/login 429) verified');
    }

    console.log('\n✅ ALL 7 SECURITY HARDENING CHECKS PASSED.');
  } finally {
    pool.query = origPoolQuery;
    resetAllLimiters();
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevDisableLimit === undefined) delete process.env.SYNCTONE_DISABLE_RATE_LIMIT;
    else process.env.SYNCTONE_DISABLE_RATE_LIMIT = prevDisableLimit;
    await new Promise((resolve) => server.close(resolve));
  }
}

runSecurityTests().catch((err) => {
  console.error('❌ Security Hardening Test Failed:', err);
  process.exit(1);
});
