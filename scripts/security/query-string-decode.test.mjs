import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pnpm = resolve(root, 'node_modules/.pnpm');
const packages = readdirSync(pnpm);
const consumers = [
  { folder: packages.find(n => /^expo-router@6\.0\.24(?:_|$)/.test(n)), name: 'expo-router' },
  { folder: packages.find(n => /^@react-navigation\+core@7\.21\.10(?:_|$)/.test(n)), name: '@react-navigation/core' }
];
for (const { folder, name } of consumers) {
  assert.ok(folder, 'Missing existing dependency: ' + name);
  const req = createRequire(resolve(pnpm, folder, 'node_modules', name, 'package.json'));
  const qs = req('query-string');
  test(name + ': query parser used by navigation', () => {
    const values = qs.parse('messageId=m%2F42&name=Jean+Louis&label=Cr%C3%A9ole&tag=x&tag=y');
    assert.equal(values.messageId, 'm/42');
    assert.equal(values.name, 'Jean Louis');
    assert.equal(values.label, 'Créole');
    assert.deepEqual(values.tag, ['x', 'y']);
    assert.equal(qs.parse('q=%C3%A5%').q, 'å%');
    assert.equal(qs.parse('q=%2525').q, '%25');
    assert.equal(qs.parse('q=%25', { decode: false }).q, '%25');
    assert.equal(qs.parseUrl('https://flexamarket.com/messages?messageId=42#chat').query.messageId, '42');
    assert.equal(qs.parse(qs.stringify({ q: 'é / +' })).q, 'é / +');
  });
}
