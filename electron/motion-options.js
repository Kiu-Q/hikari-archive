export const motions={
 idle_pantograph:['Hands by cap',true,'neutral'],
 idle_vSign:['V-sign',true,'happy'],
 wave_fast:['Wave',false,'happy'],
 react_nod:['Nod',false,''],
 react_no:['Shake head',false,''],
 react_glance:['Glance left',false,''],
 react_right:['Glance right',false,''],
 react_unwind:['Sleepy',true,'drowsy'],
 react_volunteer:['Raise hand',false,'happy'],
 idle_sit:['Floor sit',true,''],
 idle_walk:['Walk',true,'']
}
export const simple=k=>k!=='idle_walk'&&k!=='idle_sit'
export const faceList=value=>Array.isArray(value)?value:value?[value]:[]
export function pickIdleFace(value,random=Math.random){
 const choices=faceList(value)
 return choices[Math.floor(random()*choices.length)]||''
}
export function idleWeight(elapsedMs){
 const x=Math.max(0,Math.min(1,(elapsedMs-750)/450))
 return 1-x*x*(3-2*x)
}
export function option(file){
 const k=file?.replace(/\.vrma$/,'')
 if(!Object.hasOwn(motions,k))return {}
 const [,idle,face]=motions[k]
 let pref={}
 try{pref=JSON.parse(localStorage.getItem('motion118.'+k))||{}}catch{}
 return {idle:pref.idle??idle,ai:pref.ai??simple(k),face:pref.face??face}
}
export function mountOptions(faces){
 const bridge=window.electronAPI?.studioMotions
 const table=document.getElementById('motionOptions')
 if(!table)return
 for(const [key,[name]] of Object.entries(motions)){
 const row=table.insertRow(),values=option(key)
 row.insertCell().textContent=name
 for(const field of ['idle','ai','face']){
 const cell=row.insertCell()

 const input=document.createElement(field==='face'?'select':'input')
 input.id=field+'-'+key;input.setAttribute('aria-label',name+' '+field)
 if(field==='face'){
 input.multiple=true;input.size=3
 for(const f of faces)input.add(new Option(f[0].toUpperCase()+f.slice(1),f))
 for(const o of input.options)o.selected=faceList(values.face).includes(o.value);input.className='settings-text-input';input.style.cssText='padding:4px;width:100%;margin:0'
 }else{input.type='checkbox';input.checked=values[field]}
 input.onchange=async()=>{
 const value=field==='face'?Array.from(input.selectedOptions,o=>o.value):input.checked
 localStorage.setItem('motion118.'+key,JSON.stringify({...option(key),[field]:value}))
 if(bridge)try{await bridge({key,field,value})}catch{console.warn('Could not sync motion with Studio')}
 }
 cell.append(input)
 }
 }

 if(!bridge||table.dataset.connected)return
 table.dataset.connected='yes'
 let previous=''
 async function pull(){
  const data=await bridge()
  const snapshot=JSON.stringify(data)
  if(snapshot===previous)return
  previous=snapshot
  for(const key of Object.keys(motions)){
   const settings={...option(key),...data[key]}
   localStorage.setItem('motion118.'+key,JSON.stringify(settings))
   for(const field of ['idle','ai','face']){
    const el=document.getElementById(field+'-'+key)
    if(field==='face'){for(const o of el.options)o.selected=faceList(settings.face).includes(o.value)}
    else el.checked=settings[field]
   }
  }
 }
 const refresh=()=>pull().catch(()=>console.warn('Studio settings unavailable'))
 refresh()
 window.setInterval(refresh,1500)
}
