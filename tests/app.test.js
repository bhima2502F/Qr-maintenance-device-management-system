const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { generateQrToken, buildScanUrl, extractQrToken, generateQrAssets } = require('../src/utils/qr');
const { signUserToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

test('QR utility generates tokens, builds scan URLs, and extracts tokens', async () => {
  const token = generateQrToken('ast-1001');
  assert.match(token, /^QR-AST1001-[A-F0-9]{6}$/);

  const url = buildScanUrl(token, 'http://localhost:4000');
  assert.equal(url, `http://localhost:4000/?scan=${encodeURIComponent(token)}`);

  assert.equal(extractQrToken(url), token);
  assert.equal(extractQrToken('AST-1001'), 'AST-1001');

  const assets = await generateQrAssets(token, 'http://localhost:4000');
  assert.ok(assets.dataUrl.startsWith('data:image/png;base64,'));
  assert.ok(assets.svg.includes('<svg'));
});

test('Express app serves HTML5 frontend, jsQR vendor bundle, and enforces auth on protected endpoints', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    const indexRes = await fetch(`${base}/`);
    assert.equal(indexRes.status, 200);
    const html = await indexRes.text();
    assert.ok(html.includes('QR Maintain'));

    const vendorRes = await fetch(`${base}/vendor/jsQR.js`);
    assert.equal(vendorRes.status, 200);

    const unauthRes = await fetch(`${base}/api/devices`);
    assert.equal(unauthRes.status, 401);

    const token = signUserToken({
      id: 1,
      email: 'admin@qrmaintain.local',
      full_name: 'Admin',
      role: 'admin',
      department: 'IT'
    });
    assert.equal(token.split('.').length, 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
