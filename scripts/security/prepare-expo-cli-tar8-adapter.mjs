import {readFileSync,writeFileSync,readdirSync,mkdirSync,mkdtempSync,rmSync,statSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=process.cwd(), store=resolve('node_modules/.pnpm');
const pkg=JSON.parse(readFileSync('package.json','utf8'));pkg.pnpm.patchedDependencies??={};
const target='build/src/utils/npm.js';
const versions=['54.0.23','54.0.27'];
const walk=(d)=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):[join(d,e.name)]);
for(const version of versions){
 const dirs=readdirSync(store).filter(n=>n==='@expo+cli@'+version||n.startsWith('@expo+cli@'+version+'_')).map(n=>join(store,n,'node_modules/@expo/cli'));
 assert.ok(dirs.length,'missing installed CLI '+version);
 const files=dirs.map(d=>readFileSync(join(d,target),'utf8'));assert.ok(files.every(s=>s===files[0]),'different source variants for '+version);
 const original=files[0];
 for(const file of walk(join(dirs[0],'build')).filter(x=>x.endsWith('.js'))){const s=readFileSync(file,'utf8');if(/require\(["']tar["']\)/.test(s))console.log('CLI_TAR_CONSUMER',version,relative(dirs[0],file));}
 const fn=original.indexOf('async function extractNpmTarballAsync(');
 const start=original.indexOf('await pipeline(',fn);
 const ret=original.indexOf("return hash.digest('hex');",start);
 assert.ok(fn>=0&&start>fn&&ret>start,'unexpected CLI extraction shape '+version);
 const old=original.slice(start,ret+"return hash.digest('hex');".length);
 for(const x of ['transformStream','extract','onentry','filter','strip','fileList'])assert.ok(old.includes(x),'old extraction contract missing '+x+' '+version);
 console.log('CLI_OLD_EXTRACT',version,JSON.stringify(old));
 const replacement=`// tar v8 no longer returns a writable extraction stream. Spool the entire
    // archive with the original hashing pipeline, then use its file API.
    const tar8Fs = require('node:fs');
    const tar8Path = require('node:path');
    const tar8Tmp = await tar8Fs.promises.mkdtemp(tar8Path.join(require('node:os').tmpdir(), 'expo-tar8-'));
    try {
        const tar8Archive = tar8Path.join(tar8Tmp, 'template.tgz');
        await pipeline(stream, transformStream, tar8Fs.createWriteStream(tar8Archive, { flags: 'wx', mode: 0o600 }));
        await require('tar').extract({
            file: tar8Archive,
            cwd,
            filter,
            onEntry: require('./createFileTransform').createEntryResolver(name),
            strip: strip ?? 1,
        }, fileList);
        return hash.digest('hex');
    } finally {
        await tar8Fs.promises.rm(tar8Tmp, { recursive: true, force: true });
    }`;
 const patched=original.slice(0,start)+replacement+original.slice(ret+"return hash.digest('hex');".length);
 const temp=mkdtempSync(join(tmpdir(),'flexa-cli-patch-'));
 try{
  const f=join(temp,target);mkdirSync(join(temp,'build/src/utils'),{recursive:true});writeFileSync(f,original);
  execFileSync('git',['init','-q',temp]);execFileSync('git',['-C',temp,'add','--',target]);
  writeFileSync(f,patched);
  const patch=execFileSync('git',['-C',temp,'diff','--no-color','--',target],{encoding:'utf8'});
  assert.ok(patch.includes('diff --git a/'+target+' b/'+target),'invalid patch');
  const path='patches/@expo__cli@'+version+'.patch';mkdirSync('patches',{recursive:true});writeFileSync(path,patch);
  pkg.pnpm.patchedDependencies['@expo/cli@'+version]=path;
 }finally{rmSync(temp,{recursive:true,force:true})}
}
writeFileSync('package.json',JSON.stringify(pkg,null,2)+'\n');
