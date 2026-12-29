import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const root=resolve('artifacts/mobile/package.json');
const mobile=createRequire(root);
const packageRequire=(req,name)=>{
 let dir=dirname(req.resolve(name));
 for(;;){try{const p=join(dir,'package.json');const m=JSON.parse(readFileSync(p,'utf8'));if(m.name===name)return {require:createRequire(p),meta:m};}catch{}const up=dirname(dir);if(up===dir)throw Error('package not found '+name);dir=up;}
};
const expo=packageRequire(mobile,'expo');
const cli=packageRequire(expo.require,'@expo/cli');
const apple=packageRequire(mobile,'@bacons/apple-targets');
const config=packageRequire(expo.require,'@expo/config');
for(const [label,consumer] of [['Expo CLI',cli],['Apple targets',apple],['Expo config',config]]){
 test(label+' resolves patched glob/minimatch and matches real paths',()=>{
  const glob=packageRequire(consumer.require,'glob');
  assert.equal(glob.meta.version,'14.0.8');
  const min=packageRequire(glob.require,'minimatch');
  assert.equal(min.meta.version,'11.0.10');
  const {globSync}=consumer.require('glob');const {Minimatch}=glob.require('minimatch');
  const dir=mkdtempSync(join(tmpdir(),'flexa-glob-'));
  try{
   for(const p of ['targets/widget/expo-target.config.js','targets/share/expo-target.config.json','targets/widget/other.ts','targets/.hidden/expo-target.config.js','assets/logo.png','assets/nested/icon.png','assets/nested/icon.jpg']){
    const file=join(dir,p);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,'fixture');
   }
   assert.deepEqual(globSync('targets/*/expo-target.config.@(json|js)',{cwd:dir,nodir:true}).sort(),['targets/share/expo-target.config.json','targets/widget/expo-target.config.js']);
   assert.deepEqual(globSync('assets/**/*.png',{cwd:dir,nodir:true,ignore:'assets/nested/**'}),['assets/logo.png']);
   assert.equal(new Minimatch('assets/**/*.png').match('assets/nested/icon.png'),true);
   assert.equal(new Minimatch('assets/**/*.png').match('assets/nested/icon.jpg'),false);
   console.log(label,consumer.meta.version,'glob',glob.meta.version,'minimatch',min.meta.version);
  }finally{rmSync(dir,{recursive:true,force:true});}
 });
}
test('Expo CLI directly resolves patched minimatch and preserves ordinary matching',()=>{
 const min=packageRequire(cli.require,'minimatch');assert.equal(min.meta.version,'11.0.10');
 const {Minimatch,minimatch}=cli.require('minimatch');
 assert.equal(new Minimatch('assets/**/*.png').match('assets/a/x.png'),true);
 assert.equal(minimatch('assets/a/x.jpg','assets/**/*.png'),false);
 console.log('Expo CLI direct minimatch',min.meta.version);
});
{
 test('Expo CLI tar consumer creates and extracts an ordinary archive',async()=>{
  const candidate=packageRequire(cli.require,'tar');
  assert.equal(candidate.meta.version,'8.2.3');
  assert.ok(Number(process.versions.node.split('.')[0])>=22);
  const tar=cli.require('tar');
  const dir=mkdtempSync(join(tmpdir(),'flexa-tar-'));
  try{
   mkdirSync(join(dir,'src'));mkdirSync(join(dir,'dest'));
   writeFileSync(join(dir,'src','fixture.txt'),'ordinary fixture');
   await tar.create({cwd:join(dir,'src'),file:join(dir,'test.tgz'),gzip:true},['fixture.txt']);
   await tar.extract({cwd:join(dir,'dest'),file:join(dir,'test.tgz'),strict:true});
   assert.equal(readFileSync(join(dir,'dest','fixture.txt'),'utf8'),'ordinary fixture');
   assert.deepEqual(readdirSync(join(dir,'dest')),['fixture.txt']);
   console.log('Expo CLI tar',candidate.meta.version,JSON.stringify(candidate.meta.engines));
  }finally{rmSync(dir,{recursive:true,force:true});}
 });
}

test('all EAS build profiles use Node22 for tar8',()=>{const c=JSON.parse(readFileSync(resolve('artifacts/mobile/eas.json'),'utf8'));const actual=name=>c.build[name].node??(c.build[name].extends?actual(c.build[name].extends):undefined);for(const name of Object.keys(c.build))assert.equal(actual(name),'22.24.0');});
