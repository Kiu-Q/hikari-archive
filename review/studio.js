import {motions,option,faceList,pickIdleFace,idleWeight} from '../electron/motion-options.js'
const $=id=>document.getElementById(id)
const faceMap={neutral:'neutral',blinkLeft:'blinkLeft',blinkRight:'blinkRight',drowsy:'hikariDrowsy',shy:'hikariShy',happy:'hikariSmile',laugh:'hikariLaugh',wink:'hikariWink',surprised:'hikariSurprise',shocked:'hikariShock',angry:'hikariGlare',smug:'hikariSmug',calm:'hikariCalm'}
export async function studio(){
 let settings=await (await fetch('/motions')).json(),key,previous,writing=false,selected,lastTime=0
 const pending=new Map()
 const fields=['idle','ai','face']
 const pref=()=>({...option(key),...settings[key]})
 const show=()=>{
  if(!Object.hasOwn(motions,key))return
  const {idle,ai,face}=pref(),choices=faceList(face)
  $('studio-idle').checked=idle
  $('studio-ai').checked=ai
  for(const b of $('studio-face').children){
    b.disabled=!idle
    b.setAttribute('aria-pressed',String(choices.includes(b.value)))
  }
  $('clear-faces').disabled=!idle||!choices.length
  if(!idle)selected=''
  else if(!choices.includes(selected))selected=pickIdleFace(choices)
  $('idle-hint').textContent=(idle?'One face per idle.':'Enable Idle to use these faces.')+' AI replies choose their own.'
 }
 async function flush(){
  if(writing)return
  writing=true
  try{
   while(pending.size){
    const [id,body]=pending.entries().next().value
    const response=await fetch('/motions',{method:'POST',body,headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(6000)})
    const saved=await response.json(),change=JSON.parse(body)
    if(!response.ok||JSON.stringify(saved[change.key]?.[change.field])!==JSON.stringify(change.value))throw Error()
    if(pending.get(id)===body){pending.delete(id);localStorage.removeItem('studio.change.'+id)}
   }
   $('sync').textContent='Saved for Hikari ✓'
  }catch{$('sync').textContent='Pending · retrying…';setTimeout(flush,2500)}
  finally{writing=false}
 }
 function put(change){
  const {key:k,field,value}=change,id=k+'.'+field,body=JSON.stringify(change)
  settings[k]={...settings[k],[field]:value}
  pending.set(id,body)
  try{localStorage.setItem('studio.change.'+id,body)}catch{}
  $('sync').textContent='Saving…'
 }
 for(const field of fields){
  const el=$('studio-'+field)
  const change=value=>{put({key,field,value});show();flush()}
  if(field==='face'){
   for(const k of Object.keys(faceMap)){
    const b=document.createElement('button')
    b.textContent=({happy:'Smile',blinkLeft:'Blink L',blinkRight:'Blink R'})[k]||k[0].toUpperCase()+k.slice(1)
    b.value=k
    b.onclick=()=>{
     const choices=faceList(pref().face)
     if(choices.includes(k))change(choices.filter(f=>f!==k))
     else{selected=k;change([...choices,k])}
    }
    el.append(b)
   }
   $('clear-faces').onclick=()=>change([])
  }else el.onchange=()=>change(el.checked)
  for(const k of Object.keys(motions)){
   const draft=localStorage.getItem('studio.change.'+k+'.'+field)
   if(draft)put(JSON.parse(draft))
  }
 }
 if(pending.size)flush()
 setInterval(async()=>{
  if(pending.size)return
  try{const r=await fetch('/motions');if(!r.ok)return;const next=await r.json()
  if(!pending.size&&JSON.stringify(next)!==JSON.stringify(settings)){settings=next;show()}}catch{}
 },2500)
 return {
  select(file){
   selected=null;lastTime=0;previous=null
   key=file.replace(/\.vrma$/,'')
   $('motion').hidden=!Object.hasOwn(motions,key)
   $('special').hidden=$('motion').hidden===false||!file.endsWith('.vrma')
   $('special').textContent=key.startsWith('sit_')?'Configure this sequence under Idle sit.':'Automatic system motion · preview only'
   show()
  },
  apply(manager,t,duration){
   if(previous)manager.setValue(previous,0)
   previous=null
   if(!Object.hasOwn(motions,key)||!pref().idle)return
   if(t<lastTime)selected=pickIdleFace(pref().face)
   lastTime=t
   previous=faceMap[selected]
   if(previous && selected!=='neutral')manager.setValue(previous,Math.min(1,t/.18)*idleWeight((t-duration)*1000))
  }
 }
}
