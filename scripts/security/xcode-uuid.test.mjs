import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mobile = createRequire(new URL('../../artifacts/mobile/package.json', import.meta.url));
const expo = createRequire(mobile.resolve('expo/package.json'));
const config = createRequire(expo.resolve('@expo/config-plugins'));
const apple = createRequire(mobile.resolve('@bacons/apple-targets/package.json'));
const root = '0123456789ABCDEF01234567';
const settings = '0123456789ABCDEF01234568';
const group = '0123456789ABCDEF01234569';
const fixture = `// !$*UTF8*$!
{
 archiveVersion = 1;
 classes = {};
 objectVersion = 56;
 objects = {
/* Begin PBXGroup section */
  ${group} = {
    isa = PBXGroup;
    children = ();
    sourceTree = "<group>";
  };
/* End PBXGroup section */
/* Begin PBXProject section */
  ${root} /* Project object */ = {
    isa = PBXProject;
    buildConfigurationList = ${settings};
    compatibilityVersion = "Xcode 14.0";
    mainGroup = ${group};
    projectDirPath = "";
    projectRoot = "";
    targets = ();
  };
/* End PBXProject section */
/* Begin XCConfigurationList section */
  ${settings} = {
    isa = XCConfigurationList;
    buildConfigurations = ();
    defaultConfigurationIsVisible = 0;
    defaultConfigurationName = Release;
  };
/* End XCConfigurationList section */
 };
 rootObject = ${root} /* Project object */;
}
`;

function checkUuid(parent, module) {
  const consumer = createRequire(parent.resolve(module));
  assert.equal(consumer('uuid/package.json').version, '11.1.1');
  const uuid = consumer('uuid');
  assert.match(uuid.v4(), /^[0-9a-f-]{36}$/);
  assert.throws(() => uuid.v5('name', uuid.v5.DNS, new Uint8Array(15)), RangeError);
}

test('Expo config-plugins legacy Xcode parser and UUID generator', () => {
  checkUuid(config, 'xcode');
  const xcode = config('xcode');
  const dir = mkdtempSync(join(tmpdir(), 'flexa-xcode-'));
  try {
    const file = join(dir, 'project.pbxproj');
    writeFileSync(file, fixture);
    const project = xcode.project(file).parseSync();
    assert.equal(project.getFirstProject().uuid, root);
    const id = project.generateUuid();
    assert.match(id, /^[0-9A-F]{24}$/);
    assert.notEqual(id, root);
    assert.notEqual(id, project.generateUuid());
    writeFileSync(file, project.writeSync());
    assert.equal(xcode.project(file).parseSync().getFirstProject().uuid, root);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Apple targets Xcode parser, project model and file creation', () => {
  checkUuid(apple, '@bacons/xcode');
  const { parse, build } = apple('@bacons/xcode/json');
  const { XcodeProject, PBXFileReference } = apple('@bacons/xcode');
  const parsed = parse(fixture);
  assert.equal(parsed.rootObject, root);
  assert.equal(parsed.objects[root].isa, 'PBXProject');
  const roundTrip = parse(build(parsed));
  assert.equal(roundTrip.objects[group].sourceTree, '<group>');
  assert.equal(roundTrip.rootObject, root);
  const dir = mkdtempSync(join(tmpdir(), 'flexa-apple-targets-'));
  try {
    const file = join(dir, 'project.pbxproj');
    writeFileSync(file, fixture);
    const project = XcodeProject.open(file);
    assert.equal(project.rootObject.uuid, root);
    const newFile = PBXFileReference.create(project, { path: 'FlexaQATest.swift', sourceTree: '<group>' });
    assert.equal(newFile.props.path, 'FlexaQATest.swift');
    assert.equal(project.getObject(newFile.uuid), newFile);
    assert.notEqual(newFile.uuid, root);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
