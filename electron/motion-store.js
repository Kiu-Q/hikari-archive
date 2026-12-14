import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {motions} from './motion-options.js'
export const motionPath=path.join(os.homedir(),'Library','Application Support','Hikari','studio-motions.json')
export function readMotions(file=motionPath){
 try{return JSON.parse(fs.readFileSync(file,'utf8'))}
 catch(e){if(e.code==='ENOENT')return {};throw e}
}
export function writeMotion({key,field,value},file=motionPath){
 if(!Object.hasOwn(motions,key)||!['idle','ai','face'].includes(field))throw Error('Invalid motion')
 const validFace=v=>['neutral','blinkLeft','blinkRight','drowsy','shy','happy','laugh','wink','surprised','shocked','angry','smug','calm'].includes(v)
 if(field==='face' ? !(value===''||validFace(value)||(Array.isArray(value)&&value.length<=13&&new Set(value).size===value.length&&value.every(validFace))) : typeof value!=='boolean')throw Error('Invalid setting')
 fs.mkdirSync(path.dirname(file),{recursive:true})
 const lock=file+'.lock'
 const fd=fs.openSync(lock,'wx')
 try{
  const data=readMotions(file)
  data[key]={...data[key],[field]:value}
  const tmp=file+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(data,null,2),{flush:true,mode:0o600})
  fs.renameSync(tmp,file)
  return data
 }finally{fs.closeSync(fd);fs.unlinkSync(lock)}
}
