import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const mobile = createRequire(join(root, 'artifacts/mobile/package.json'));
const expo = createRequire(mobile.resolve('expo/package.json'));
const cliRoots = [mobile.resolve('@expo/cli/package.json'), expo.resolve('@expo/cli/package.json')];
assert.equal(new Set(cliRoots).size, 2, 'exercise both locked SDK 54 CLI versions');
for (const pkg of cliRoots) {
  const cli = createRequire(pkg);
  const cliVersion = cli('./package.json').version;
  test('Expo CLI ' + cliVersion + ': streamed npm archive, checksum, filter and rename', async () => {
    const tar = cli('tar');
    assert.equal(cli('tar/package.json').version, '8.2.3');
    const { extractLocalNpmTarballAsync } = cli('./build/src/utils/npm.js');
    const dir = mkdtempSync(join(tmpdir(), 'flexa-tar8-'));
    try {
      mkdirSync(join(dir, 'package', 'android'), { recursive: true });
      writeFileSync(join(dir, 'package', 'gitignore'), 'node_modules\n');
      writeFileSync(join(dir, 'package', 'android', 'HelloWorld.txt'), 'template');
      writeFileSync(join(dir, 'package', 'excluded.txt'), 'excluded');
      const archive = join(dir, 'template.tgz');
      await tar.create({ cwd: dir, gzip: true, file: archive }, ['package/gitignore', 'package/android/HelloWorld.txt', 'package/excluded.txt']);
      const dest = join(dir, 'out');
      const checksum = await extractLocalNpmTarballAsync(archive, { cwd: dest, name: 'FlexaQA', checksumAlgorithm: 'sha256',
        fileList: ['package/gitignore', 'package/android/HelloWorld.txt'],
        filter: path => !path.includes('excluded') });
      assert.equal(checksum, createHash('sha256').update(readFileSync(archive)).digest('hex'));
      assert.equal(readFileSync(join(dest, '.gitignore'), 'utf8'), 'node_modules\n');
      assert.equal(readFileSync(join(dest, 'android', 'flexaqa.txt'), 'utf8'), 'template');
      assert.equal(existsSync(join(dest, 'excluded.txt')), false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('Expo CLI ' + cliVersion + ': interrupted archive stream rejects without accepting partial input', async () => {
    const { extractNpmTarballAsync } = cli('./build/src/utils/npm.js');
    assert.equal(typeof extractNpmTarballAsync, 'function');
    const dir = mkdtempSync(join(tmpdir(), 'flexa-tar8-interrupted-'));
    const marker = new Error('fixture stream interrupted');
    try {
      const dest = join(dir, 'out');
      mkdirSync(dest);
      const broken = Readable.from((async function* () {
        yield Buffer.from([0x1f, 0x8b]);
        throw marker;
      })());
      await assert.rejects(
        extractNpmTarballAsync(broken, { cwd: dest, name: 'FlexaQA', checksumAlgorithm: 'sha256' }),
        /fixture stream interrupted/
      );
      assert.deepEqual(readdirSync(dest), [], 'early interruption must not leave extracted files');
      assert.equal(broken.destroyed, true, 'failed input must be closed');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

const fingerprint = createRequire(expo.resolve('@expo/fingerprint/package.json'));
test('actual fingerprint ignore engine retains positive, negated, nested and parent patterns', () => {
  assert.equal(fingerprint('minimatch/package.json').version, '11.0.26');
  const { isIgnoredPath, buildPathMatchObjects, buildDirMatchObjects } = fingerprint('./build/utils/Path.js');
  assert.equal(isIgnoredPath('../node_modules/pkg/index.js', ['**/node_modules/**']), true);
  assert.equal(isIgnoredPath('app/index.tsx', ['**/node_modules/**']), false);
  assert.equal(isIgnoredPath('app/index.tsx', ['**/*', '!app/index.tsx']), false);
  assert.equal(isIgnoredPath('app/.gitignore', ['**/.gitignore']), true);
  assert.equal(isIgnoredPath('app/test+api.ts', ['**/*.@(ts|tsx|js)']), true);
  assert.equal(buildDirMatchObjects(buildPathMatchObjects(['**/node_modules/**'])).length, 1);
});

const parents = [
  ...cliRoots, mobile.resolve('@bacons/apple-targets/package.json'),
  expo.resolve('@expo/config/package.json'), expo.resolve('@expo/config-plugins/package.json'),
  expo.resolve('@expo/metro-config/package.json'), expo.resolve('@expo/fingerprint/package.json'),
  mobile.resolve('expo-updates/package.json')
];
for (const pkg of new Set(parents)) {
  const consumer = createRequire(pkg);
  test(consumer('./package.json').name + '@' + consumer('./package.json').version + ': native and router file discovery', async () => {
    const glob = consumer('glob');
    assert.equal(consumer('glob/package.json').version, '15.0.14');
    const dir = mkdtempSync(join(tmpdir(), 'flexa-glob14-'));
    try {
      const files = ['ios/Flexa.xcodeproj/project.pbxproj', 'ios/Flexa/AppDelegate.swift', 'android/app/build.gradle',
        'app/test+api.ts', 'app/.gitignore', 'app/node_modules/ignored.ts', 'targets/widget/expo-target.config.js'];
      for (const file of files) { const dest = join(dir, file); mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, 'test'); }
      assert.deepEqual(glob.sync('ios/**/*.xcodeproj', { cwd: dir }), ['ios/Flexa.xcodeproj']);
      assert.deepEqual(glob.globSync('ios/*/AppDelegate.@(m|mm|swift)', { cwd: dir }), ['ios/Flexa/AppDelegate.swift']);
      assert.deepEqual(await glob.glob('**/*+api.@(ts|tsx|js|jsx)', { cwd: dir }), ['app/test+api.ts']);
      assert.deepEqual(await glob.glob('**/.gitignore', { cwd: dir, dot: true }), ['app/.gitignore']);
      assert.deepEqual(await glob.glob('app/**/*.ts', { cwd: dir, ignore: ['**/node_modules/**'] }), ['app/test+api.ts']);
      assert.deepEqual(glob.globSync('targets/*/expo-target.config.@(json|js)', { cwd: dir }), ['targets/widget/expo-target.config.js']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test('UAParser same-major security versions are installed and parse standard browser agents', () => {
  const store = join(root, 'node_modules/.pnpm');
  const versions = new Set();
  for (const entry of readdirSync(store).filter(name => /^ua-parser-js@/.test(name))) {
    const pkg = join(store, entry, 'node_modules/ua-parser-js/package.json');
    if (!existsSync(pkg)) continue;
    const metadata = JSON.parse(readFileSync(pkg, 'utf8'));
    assert.ok(['0.7.42', '1.0.42'].includes(metadata.version), 'unexpected UAParser version ' + metadata.version);
    versions.add(metadata.version);
    const Parser = createRequire(pkg)('ua-parser-js');
    const result = new Parser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36').getResult();
    assert.equal(result.browser.name, 'Chrome');
    assert.equal(result.os.name, 'Windows');
  }
  assert.deepEqual([...versions].sort(), ['0.7.42', '1.0.42']);
});
