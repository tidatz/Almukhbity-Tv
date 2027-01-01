import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,existsSync,mkdirSync,writeFileSync,unlinkSync,statSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
export function createEnv({dbPath=':memory:',mediaDir=null,videoProvider='r2'}={}){
 const sql=new DatabaseSync(dbPath);sql.exec('PRAGMA foreign_keys=ON');
 sql.exec("CREATE TABLE IF NOT EXISTS _local_migrations(name TEXT PRIMARY KEY)");
 for(const file of readdirSync(join(root,'migrations')).filter(f=>f.endsWith('.sql')).sort()){
  if(sql.prepare('SELECT 1 FROM _local_migrations WHERE name=?').get(file))continue;
  if(file==='0001_initial.sql'&&sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get()){sql.prepare('INSERT INTO _local_migrations VALUES(?)').run(file);continue}
  sql.exec('BEGIN');try{sql.exec(readFileSync(join(root,'migrations',file),'utf8'));sql.prepare('INSERT INTO _local_migrations VALUES(?)').run(file);sql.exec('COMMIT')}catch(err){sql.exec('ROLLBACK');throw err}
 }
 const DB={prepare(query){let args=[];return {bind(...values){args=values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v);return this},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}}},async batch(stmts){sql.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
 const blobs=new Map();if(mediaDir)mkdirSync(mediaDir,{recursive:true});const physical=k=>join(mediaDir,Buffer.from(k).toString('hex'));
 const read=k=>mediaDir?(existsSync(physical(k))?readFileSync(physical(k)):null):blobs.get(k);
 const MEDIA={async put(k,data){if(mediaDir)writeFileSync(physical(k),data);else blobs.set(k,Buffer.from(data))},async head(k){const v=read(k);return v?{size:v.length}:null},async get(k,opt={}){const v=read(k);if(!v)return null;return {body:opt.range?v.subarray(opt.range.offset,opt.range.offset+opt.range.length):v}},async delete(k){if(mediaDir){if(existsSync(physical(k)))unlinkSync(physical(k))}else blobs.delete(k)}};
 const mimes={'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png'};
 const ASSETS={async fetch(req){const path=new URL(req.url).pathname,base=resolve(root,'public');let f=resolve(base,'.'+path);if(!f.startsWith(base+'/')||!existsSync(f)||!statSync(f).isFile())f=join(base,'index.html');return new Response(readFileSync(f),{headers:{'Content-Type':mimes[extname(f)]||'application/octet-stream'}})}};
 return {DB,MEDIA,ASSETS,VIDEO_PROVIDER:videoProvider,MAX_UPLOAD_MB:videoProvider==='d1'?'4':'25',VIEW_SALT:'test-only',sql};
}
