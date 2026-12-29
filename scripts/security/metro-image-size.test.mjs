import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pnpm = resolve(root, 'node_modules/.pnpm');
const versions = readdirSync(pnpm).filter(name => /^metro@0\.83\.(3|7)(?:_|$)/.test(name));
assert.equal(versions.length, 2, 'Exercise both existing Metro versions');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD/0AAAAASUVORK5CYII=', 'base64');
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16"></svg>');
for (const version of versions) {
  const req = createRequire(resolve(pnpm, version, 'node_modules/metro/package.json'));
  const { getAssetSize, getAssetData } = req('./src/Assets.js');
  const imageSize = req('image-size');
  test(version + ': real Metro image asset consumer', () => {
    assert.equal(typeof imageSize.default, 'function');
    assert.deepEqual(getAssetSize('png', png, 'pixel.png'), { width: 1, height: 1 });
    assert.deepEqual(getAssetSize('svg', svg, 'test.svg'), { width: 32, height: 16 });
    assert.equal(getAssetSize('txt', Buffer.from('text'), 'test.txt'), null);
    assert.throws(() => getAssetSize('png', Buffer.alloc(0), 'empty.png'));
    assert.throws(() => getAssetSize('png', Buffer.from('not an image'), 'invalid.png'));
  });
  test(version + ': real Metro local-file asset consumer', async () => {
    const dir = mkdtempSync(resolve(tmpdir(), 'flexa-image-size-'));
    try {
      const file = resolve(dir, 'pixel.png');
      writeFileSync(file, png);
      const info = await getAssetData(file, 'pixel.png', [], 'ios', '/assets');
      assert.equal(info.width, 1);
      assert.equal(info.height, 1);
      assert.deepEqual(info.scales, [1]);
      assert.deepEqual(info.files, [file]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
