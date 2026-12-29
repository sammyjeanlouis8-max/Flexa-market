import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
const input=JSON.parse(readFileSync('scripts/security/cumulative-dependency-inputs.json','utf8'));
const command=process.argv[2];
const sha=v=>{if(!/^[0-9a-f]{40}$/.test(v))throw Error('Invalid SHA');return v;};
const git=(args)=>execFileSync('git', args,{encoding:'utf8',maxBuffer:32*1024*1024});
const write=entries=>{for(const [path,content] of Object.entries(entries)){if(!/^[\w@.()/\-]+$/.test(path)||path.startsWith('/')||path.includes('..'))throw Error('Invalid file path '+path);mkdirSync(dirname(path), {recursive:true});writeFileSync(path,content);}};
if(command==='check-main'){
  const main=git(['rev-parse','refs/remotes/origin/main']).trim();
  if(main!==sha(input.base)) throw Error('main moved; regenerate QA input. main='+main);
  console.log('Exact main checked',main);
  for(const p of input.heads){git(['cat-file','-e',sha(p.head)+'^{commit}']);git(['cat-file','-e',sha(p.base)+'^{commit}']);}
} else if(command==='materialize'){
  write(input.files);write(input.tests);
  const manifest=JSON.parse(input.files['package.json']);
  console.log('CUMULATIVE root overrides',Object.keys(manifest.pnpm.overrides).length);
  console.log('CUMULATIVE patch entries',Object.keys(manifest.pnpm.patchedDependencies).length);
} else if(command==='apply-source'){
  const exclude=[...Object.keys(input.files),...Object.keys(input.tests),'pnpm-lock.yaml'].map(p=>':(exclude,literal)'+p);
  exclude.push(':(exclude,glob).github/workflows/**');
  for(const p of input.heads){
    const args=['diff','--binary',sha(p.base),sha(p.head),'--','.',...exclude];
    const patch=git(args);
    if(!patch.trim()){console.log('No additional source in PR',p.n);continue;}
    console.log('Apply source from PR',p.n,p.head);
    const result=spawnSync('git',['apply','--3way','--index','-'],{input:patch,encoding:'utf8',maxBuffer:16*1024*1024});
    if(result.stdout)console.log(result.stdout);
    if(result.stderr)console.error(result.stderr);
    if(result.status!==0){console.error('INTEGRATION CONFLICT PR',p.n,git(['diff','--name-only','--diff-filter=U']));process.exit(1);}
  }
  console.log('Cumulative source patches applied in this disposable runner; no GitHub refs changed.');
  console.log(git(['diff','--cached','--stat']));
} else throw Error('Unknown command');
