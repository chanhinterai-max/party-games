import test from 'node:test';
import assert from 'node:assert/strict';
import { qrMatrix, qrSvgPath } from './qrcode.js';

test('QR encoder: site URL is version 3, has finder patterns and a 4-module quiet zone', () => {
  const { size, modules, version } = qrMatrix('https://party-games-one-pi.vercel.app');
  assert.equal(version, 3);
  assert.equal(size, 29);
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    assert.equal(modules[r0][c0], 1);
    assert.equal(modules[r0 + 1][c0 + 1], 0);
    assert.equal(modules[r0 + 3][c0 + 3], 1);
  }
  const { dim, d } = qrSvgPath('https://party-games-one-pi.vercel.app');
  assert.equal(dim, size + 8);
  assert.ok(d.startsWith('M'));
});
