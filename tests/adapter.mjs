import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync,mkdirSync,writeFileSync,unlinkSync,statSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
export function createEnv({dbPath=':memory:',mediaDir=null}={}){
 const sql=new DatabaseSync(dbPath);sql.exec('PRAGMA foreign_keys=ON');
 if(!sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get())sql.exec(readFileSync(join(root,'migrations/0001_initial.sql'),'utf8'));
 const DB={prepare(query){let args=[];return {bind(...values){args=values;return this},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}}},async batch(stmts){sql.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
 const blobs=new Map();if(mediaDir)mkdirSync(mediaDir,{recursive:true});const physical=k=>join(mediaDir,Buffer.from(k).toString('hex'));
 const read=k=>mediaDir?(existsSync(physical(k))?readFileSync(physical(k)):null):blobs.get(k);
 const MEDIA={async put(k,data){if(mediaDir)writeFileSync(physical(k),data);else blobs.set(k,Buffer.from(data))},async head(k){const v=read(k);return v?{size:v.length}:null},async get(k,opt={}){const v=read(k);if(!v)return null;return {body:opt.range?v.subarray(opt.range.offset,opt.range.offset+opt.range.length):v}},async delete(k){if(mediaDir){if(existsSync(physical(k)))unlinkSync(physical(k))}else blobs.delete(k)}};
 const mimes={'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png'};
 const ASSETS={async fetch(req){const path=new URL(req.url).pathname,base=resolve(root,'public');let f=resolve(base,'.'+path);if(!f.startsWith(base+'/')||!existsSync(f)||!statSync(f).isFile())f=join(base,'index.html');return new Response(readFileSync(f),{headers:{'Content-Type':mimes[extname(f)]||'application/octet-stream'}})}};
 return {DB,MEDIA,ASSETS,VIDEO_PROVIDER:'r2',MAX_UPLOAD_MB:'25',VIEW_SALT:'test-only',sql};
}
