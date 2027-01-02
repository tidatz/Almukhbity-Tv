import fs from 'node:fs/promises';
const account=process.env.CLOUDFLARE_ACCOUNT_ID, token=process.env.CLOUDFLARE_API_TOKEN;
if(!/^[a-f0-9]{32}$/i.test(account||'')||!token)throw Error('Configure CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN securely in GitHub Actions.');
const cfg=JSON.parse(await fs.readFile('wrangler.jsonc','utf8'));
const name=cfg.d1_databases[0].database_name, bucket=cfg.r2_buckets?.[0]?.bucket_name;
async function cf(path,{method='GET',body}={}){
 const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok||data.success!==true)throw Object.assign(new Error('Cloudflare '+method+' '+path.split('?')[0]+' failed: '+r.status+' '+(data.errors||[]).map(e=>e.message).join('; ')),{status:r.status});
 return data;
}
let database;
for(let page=1;page<=100;page++){
 const d=await cf('/d1/database?page='+page+'&per_page=100');
 database=(d.result||[]).find(x=>x.name===name);
 if(database||!d.result?.length||page>=(d.result_info?.total_pages||page))break;
}
if(!database)throw Error('The authorized existing D1 database was not found; refusing to create or substitute another.');
console.log('Reusing D1 database:',name);
const uuid=database.uuid;
if(!/^[a-f0-9-]{36}$/i.test(uuid||'')||uuid!==cfg.d1_databases[0].database_id)throw Error('D1 identity does not match the authorized production database; refusing deployment.');
if(bucket||cfg.vars?.VIDEO_PROVIDER!=='d1')throw Error('Only the authorized D1 pilot provider can be deployed; R2/Stream activation is out of scope.');
console.log('D1 preview mode: R2 is not provisioned.');
cfg.d1_databases[0].database_id=uuid;
// This generated configuration remains in the Actions runner, never committed.
await fs.writeFile('wrangler.jsonc',JSON.stringify(cfg,null,2)+'\n');
console.log('Cloudflare resources verified; Wrangler configuration prepared.');
