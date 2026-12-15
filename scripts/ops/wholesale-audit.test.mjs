import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {inventory} from './wholesale-audit.mjs';
import {wholesaleBridgeReady as ready} from '../../artifacts/api-server/src/lib/wholesaleBridgeReady.ts';
const env={FLEXA_BRIDGE_SECRET:'sample', FLEXA_WHOLESALE_BASE_URL:'https://bridge.example.org'};
test('new transfers require valid config',()=>{
  assert.equal(ready(env),true);
  for(const value of [undefined,'','bad','http://example.org','https://x:y@example.org','https://example.org?key=x'])
    assert.equal(ready({...env,FLEXA_WHOLESALE_BASE_URL:value}),false);
  assert.equal(ready({...env,FLEXA_BRIDGE_SECRET:' '}),false);
  assert.equal(ready({...env,FLEXA_WHOLESALE_TRANSFERS_DISABLED:'true'}),false);
});
test('all three entrypoints guard before processing, reconciliation stays separate',()=>{
  const src=readFileSync('artifacts/api-server/src/routes/transfers.ts','utf8');
  assert.equal((src.match(/router\.post\("\/wallet\/cross-app[^\n]+\n  if \(!wholesaleBridgeReady\(process.env\)\)/g)||[]).length,3);
  assert.equal((src.match(/wholesaleBridgeReady\(process.env\)/g)||[]).length,3);
  assert.ok(src.includes('/admin/cross-app/reconcile'));
});
const repo='sammyjeanlouis8-max/Flexa-market';
const service={name:'market',github:{repo,branch:'main'},envs:[{key:'DATABASE_URL',value:'private-value'}]};
const legacy={name:'extra',github:{repo:'owner/_flexa-wholesale',branch:'main',deploy_on_push:true}};
const app={id:'one', spec:{name:'lionfish-app',services:[service]}};
test('read-only inventory paginates and excludes secret values',async()=>{
  let n=0;
  const items=await inventory('fake',async(url,opts)=>{
    assert.equal(opts.method,'GET');
    assert.equal(opts.redirect,'error');
    assert.ok(url.endsWith('page='+(++n)));
    return {ok:true,json:async()=>n===1?{apps:[app],links:{pages:{next:'untrusted'}}}:
      {apps:[{id:'two',spec:{name:'legacy',workers:[legacy]}}],meta:{total:2}}};
  });
  assert.equal(items[1].components[0].review,true);
  assert.equal(items[0].components[0].review,false);
  assert.ok(!JSON.stringify(items).includes('private-value'));
});
test('inventory fails closed',async()=>{
  await assert.rejects(inventory('fake',async()=>({ok:false,status:403})),/403/);
  await assert.rejects(inventory('fake',async()=>({ok:true,json:async()=>({apps:[],meta:{total:2}})})),/Incomplete/);
});
test('actual jq deployment guard accepts Market and refuses wrong ID, branch, repo or legacy job',()=>{
  const workflow=readFileSync('.github/workflows/deploy.yml','utf8');
  const expr=workflow.split('--arg repo "$GITHUB_REPOSITORY" \'')[1].split("' >/dev/null")[0];
  const ok=a=>spawnSync('jq',['-e','--arg','id','one','--arg','repo',repo,expr],{input:JSON.stringify({app:a})}).status===0;
  assert.ok(ok(app));
  for(const bad of [{...app,id:'two'},{...app,spec:{...app.spec,jobs:[legacy]}},
    {id:'one',spec:{services:[legacy]}},{id:'one',spec:{services:[{github:{repo,branch:'dev'}}]}}])
    assert.equal(ok(bad),false);
});
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
test('missing bridge returns 503 before access to wallet or remote calls',async()=>{
  const code=readFileSync('artifacts/api-server/src/routes/transfers.ts','utf8');
  for(const suffix of ['/search','/preview','']){
    const start=code.indexOf('router.post("/wallet/cross-app'+suffix+'"');
    const body=code.slice(start,code.indexOf('\n});',start)+4);
    let cb,status,payload;
    vm.runInNewContext(stripTypeScriptTypes(body),{router:{post:(...args)=>cb=args.at(-1)},
      requireAuth(){},requireCardNotBlocked(){},process:{env:{}},wholesaleBridgeReady:ready});
    await cb({}, {status(n){status=n;return this},json(data){payload=data}});
    assert.equal(status,503);
    assert.equal(payload.code,'WHOLESALE_BRIDGE_UNAVAILABLE');
  }
});
test('launch handler never publishes private base URL and retains explicit public override',()=>{
  const code=readFileSync('artifacts/api-server/src/routes/wholesale.ts','utf8');
  const start=code.indexOf('router.get("/wholesale/launch"');
  const body=code.slice(start,code.indexOf('\n});',start)+4);
  let cb,payload;
  const config={...env};
  vm.runInNewContext(stripTypeScriptTypes(body),{router:{get:(_,fn)=>cb=fn},process:{env:config},
    WHOLESALE_PUBLIC_LAUNCH:true,WHOLESALE_CATEGORIES:[]});
  for(const url of [null,'https://public.example.org']){
    if(url)config.FLEXA_WHOLESALE_PUBLIC_URL=url;
    cb({query:{lang:'ht'}},{json(data){payload=data}});
    assert.equal(payload.url,url?url+'?lang=ht':null);
    assert.equal(payload.native,true);
  }
});
