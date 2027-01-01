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
if(!database){database=(await cf('/d1/database',{method:'POST',body:{name}})).result;console.log('Created D1 database:',name);}
else console.log('Reusing D1 database:',name);
const uuid=database.uuid;
if(!/^[a-f0-9-]{36}$/i.test(uuid||''))throw Error('Invalid D1 database UUID.');
if(bucket){try{await cf('/r2/buckets/'+encodeURIComponent(bucket));console.log('Reusing R2 bucket:',bucket);}
catch(e){if(e.status!==404)throw e;await cf('/r2/buckets',{method:'POST',body:{name:bucket}});console.log('Created R2 bucket:',bucket);}}else console.log('D1 preview mode: R2 is not provisioned.');
cfg.d1_databases[0].database_id=uuid;
// This generated configuration remains in the Actions runner, never committed.
await fs.writeFile('wrangler.jsonc',JSON.stringify(cfg,null,2)+'\n');
console.log('Cloudflare resources verified; Wrangler configuration prepared.');
