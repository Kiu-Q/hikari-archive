import {readMotions,writeMotion} from '../electron/motion-store.js'
import http from 'node:http'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const js=buildSync({absWorkingDir:process.cwd(),entryPoints:['viewer.js'],bundle:true,write:false}).outputFiles[0].contents
const base='../electron/assets/',files=fs.readdirSync(base+'VRMA').filter(x=>x.endsWith('.vrma'))
const assets=new Set(['VRM/sample.vrm',...files.map(x=>'VRMA/'+x)])
fs.mkdirSync('history',{recursive:true})
const host='127.0.0.1:41739'
http.createServer((q,r)=>{
const send=(data,type='application/json')=>{r.setHeader('Content-Type',type);r.end(data)}
const fail=()=>{r.statusCode=400;r.end()}
r.setHeader('Cache-Control','no-store')
if(q.headers.host!==host||q.headers.origin&&q.headers.origin!=='http://'+host)return fail()
const route=q.url.split('?',1)[0]
if(route==='/motions'){
 if(q.method==='GET')return send(JSON.stringify(readMotions()))
 if(q.method!=='POST'||q.headers['content-type']!=='application/json'||q.headers.origin!=='http://'+host)return fail()
 let body=''
 q.on('data',d=>{body+=d;if(body.length>2048)q.destroy()})
 q.on('end',()=>{try{send(JSON.stringify(writeMotion(JSON.parse(body))))}catch{fail()}})
 return
}
if(route==='/notes'&&q.method==='POST'&&q.headers['content-type']==='application/json'){
let body='';q.setEncoding('utf8');q.on('data',d=>{body+=d;if(body.length>100000)q.destroy()})
q.on('end',()=>{try{
const {id,note,rating}=JSON.parse(body)
if(!/^[\w.]{1,60}$/.test(id)||typeof note!=='string'||!['','Keep','Adjust','Remove'].includes(rating))return fail()
const data=JSON.parse(fs.readFileSync('feedback.json'))
data[id]={rating,note,updated:new Date().toISOString()}
fs.appendFileSync('history/revisions.jsonl',JSON.stringify({id,...data[id]})+'\n',{flush:true})
fs.writeFileSync('feedback.tmp',JSON.stringify(data,null,2));fs.renameSync('feedback.tmp','feedback.json');send(JSON.stringify({id,...data[id]}))
}catch(e){console.error(e.message);r.statusCode=500;r.end()}});return}
if(route==='/')return send(fs.readFileSync('index.html'),'text/html; charset=utf-8')
if(route==='/viewer.js')return send(js,'text/javascript')
if(route==='/notes')return send(fs.readFileSync('feedback.json'))
if(route==='/files')return send(JSON.stringify(files))
if(assets.has(route.slice(1)))return fs.createReadStream(base+route.slice(1)).pipe(r)
fail()
}).listen(41739,'127.0.0.1',()=>console.log('http://'+host))
