import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,readdirSync,createReadStream,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const store=resolve('node_modules/.pnpm');
for(const version of ['54.0.23','54.0.27']){
 const dirs=readdirSync(store).filter(n=>n==='@expo+cli@'+version||n.startsWith('@expo+cli@'+version+'_')).map(n=>join(store,n,'node_modules/@expo/cli'));
 assert.ok(dirs.length,'expected CLI '+version);
 for(const dir of dirs){
  const req=createRequire(join(dir,'package.json'));
  const {extractNpmTarballAsync}=req('./build/src/utils/npm.js');
  const tar=req('tar');
  test('actual Expo '+version+' npm extraction: digest, strip, name, gitignore, filter, and cleanup',async()=>{
   const dir=mkdtempSync(join(tmpdir(),'flexa-expo-template-'));
   const prior=new Set(readdirSync(tmpdir()).filter(n=>n.startsWith('expo-tar8-')));
   try{
    mkdirSync(join(dir,'src/package'),{recursive:true});mkdirSync(join(dir,'out'));
    for(const [name,value] of [['HelloWorld.txt','rename'],['gitignore','ignore'],['excluded.txt','not extracted']])writeFileSync(join(dir,'src/package',name),value);
    const archive=join(dir,'template.tgz');
    await tar.create({cwd:join(dir,'src'),file:archive,gzip:true},['package']);
    const digest=await extractNpmTarballAsync(createReadStream(archive),{cwd:join(dir,'out'),name:'FlexaQaApp',strip:1,checksumAlgorithm:'sha256',filter:path=>!path.endsWith('excluded.txt')});
    assert.equal(digest,createHash('sha256').update(readFileSync(archive)).digest('hex'));
    assert.equal(readFileSync(join(dir,'out/FlexaQaApp.txt'),'utf8'),'rename');
    assert.equal(readFileSync(join(dir,'out/.gitignore'),'utf8'),'ignore');
    assert.equal(existsSync(join(dir,'out/excluded.txt')),false);
    assert.deepEqual(readdirSync(tmpdir()).filter(n=>n.startsWith('expo-tar8-')&&!prior.has(n)),[]);
    mkdirSync(join(dir,'failed'));
    const broken=Readable.from((async function*(){yield Buffer.from('partial');throw Error('fixture stream failed')})());
    await assert.rejects(extractNpmTarballAsync(broken,{cwd:join(dir,'failed'),name:'FlexaQaApp'}),/fixture stream failed/);
    assert.deepEqual(readdirSync(join(dir,'failed')),[]);
    assert.deepEqual(readdirSync(tmpdir()).filter(n=>n.startsWith('expo-tar8-')&&!prior.has(n)),[]);
   }finally{rmSync(dir,{recursive:true,force:true})}
  });
 }
}
