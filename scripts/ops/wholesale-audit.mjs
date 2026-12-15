import { pathToFileURL } from 'node:url';
const groups = ['services','static_sites','workers','jobs','functions','databases'];
export function report(app) {
  const spec = app.spec;
  if (!app.id || !spec || !spec.name) throw Error('Missing app metadata');
  const components = groups.flatMap(group => (spec[group] ?? []).map(c => ({
    group, name:c.name, repo:c.github?.repo, branch:c.github?.branch,
    push:c.github?.deploy_on_push, source:c.source_dir, docker:c.dockerfile_path,
    cluster:c.cluster_name, engine:c.engine, size:c.instance_size_slug, count:c.instance_count,
    review:/wholesale/i.test([spec.name,c.name,c.github?.repo,c.source_dir,c.dockerfile_path,c.git?.repo_clone_url,c.image?.repository].join(' ')),
    keys:[...(spec.envs ?? []),...(c.envs ?? [])].map(e=>e.key).filter(k=>/WHOLESALE|DATABASE_URL|BRIDGE/.test(k))
  })));
  return {id:app.id, name:spec.name, active:app.active_deployment?.phase ?? null,
    latest:app.most_recent_deployment?.phase ?? null, components};
}
export async function inventory(token, get=fetch) {
  if (!token) throw Error('Missing DO_API_TOKEN');
  const result=[];
  for(let page=1;page<=1000;page++) {
    const r=await get('https://api.digitalocean.com/v2/apps?per_page=100&page='+page,
      {method:'GET', redirect:'error', signal:AbortSignal.timeout(30000), headers:{Authorization:'Bearer '+token}});
    if(!r.ok) throw Error('Apps HTTP '+r.status);
    const body=await r.json();
    if(!Array.isArray(body.apps)) throw Error('Invalid Apps response');
    result.push(...body.apps.map(report));
    if(!body.links?.pages?.next) {
      if(body.meta?.total != null && body.meta.total!==result.length) throw Error('Incomplete inventory');
      if(new Set(result.map(a=>a.id)).size!==result.length) throw Error('Duplicate app ID');
      return result;
    }
  }
  throw Error('Too many pages');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await inventory(process.env.DO_API_TOKEN),null,2)); }
  catch(e) { console.error('Inventory failed:',e.message); process.exitCode=1; }
}
