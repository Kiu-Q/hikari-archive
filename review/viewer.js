import './ideas.js'
import {studio} from './studio.js'
import {alignFloor} from '../shared/canvas-floor.js'
import {floorTail,restoreTail,swayTail} from '../shared/tail-floor.js'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {VRMLoaderPlugin} from '@pixiv/three-vrm'
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation'
import {configureHairCollisions} from '../shared/hair-collisions.js'
import {completeStandingIdleClip} from '../shared/standing-idle.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {MusicSway} from '../electron/music-sway.js'
const $=id=>document.getElementById(id),path='/'
async function main(){
const stage=document.querySelector('section')
const loader=new GLTFLoader().register(p=>new VRMLoaderPlugin(p)).register(p=>new VRMAnimationLoaderPlugin(p))
const vrm=(await loader.loadAsync(path+'VRM/sample.vrm')).userData.vrm
const scene=new T.Scene(),render=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true}),cam=new T.OrthographicCamera(-.55,.55,1.97,-.17,.01,15)
scene.add(vrm.scene,new T.HemisphereLight(0xffffff,0xffeeef,1.0))
const key=new T.DirectionalLight(0xffffff,0.92);key.position.set(1,3,4);scene.add(key)
vrm.scene.rotation.y=Math.PI;vrm.scene.traverse(o=>o.frustumCulled=false);configureHairCollisions(vrm)
const bone=n=>vrm.humanoid.getRawBoneNode(n).getWorldPosition(new T.Vector3())
async function clipAt(f){return createVRMAnimationClip((await loader.loadAsync(f+'.vrma')).userData.vrmAnimations[0],vrm)}
const idle=completeStandingIdleClip(await clipAt(path+'VRMA/idle_loop'),vrm)
stage.append(render.domElement)
const controls=new OrbitControls(cam,render.domElement),mix=new T.AnimationMixer(vrm.scene)
render.setPixelRatio(Math.min(devicePixelRatio,2))
function resize(){
 const w=stage.clientWidth,h=stage.clientHeight
 render.setSize(w,h);cam.left=-w/h;cam.right=w/h;cam.top=1;cam.bottom=-1;cam.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(stage)
function view(a=0,face=false){
 const y=face?1.45:.92
 cam.position.set(5*Math.sin(a),y,5*Math.cos(a));controls.target.set(0,y,0);cam.zoom=face?3.2:1;controls.update();cam.updateProjectionMatrix()
}
$('front').onclick=()=>view();$('side').onclick=()=>view(Math.PI/2);$('back').onclick=()=>view(Math.PI);$('closeup').onclick=()=>view(0,true)
const json=url=>fetch(url).then(r=>r.json()),notes=await json('/notes')
const keyFor=k=>'hikari.draft.'+k
const settings=await studio()
const poses=['idle_pantograph.vrma',...(await json('/files')).filter(f=>f!=='idle_pantograph.vrma'),'Music_sway_120_bpm']
const faces=['neutral',...Object.keys(vrm.expressionManager.expressionMap).filter(k=>k.startsWith('hikari')||k.startsWith('blink'))]
const all=[...poses,...faces],nav=document.querySelector('nav'),note=$('note')
let id,list,t=0,playing=true,clip,sway,busy=false,timer
const label=k=>({'react_glance.vrma':'Glance left','react_right.vrma':'Glance right','react_unwind.vrma':'Sleepy'})[k]||k.replace('hikari','').replace('.vrma','').replaceAll('_',' ').replace(/^./,s=>s.toUpperCase())
function refresh(){
 for(const b of nav.children){const n=notes[b.value];b.textContent=({Keep:'✓ ',Adjust:'✎ ',Remove:'× '})[n?.rating]||(n?.note?'• ':'');b.textContent+=label(b.value);b.classList.toggle('active',b.value===id)}
 $('count').textContent=all.filter(k=>notes[k]?.note||notes[k]?.rating).length+' / '+all.length+' REVIEWED'
 for(const b of $('ratings').children)b.classList.toggle('active',notes[id]?.rating===b.textContent)
}
const pending=new Map()
function schedule(delay=350){
 clearTimeout(timer)
 timer=setTimeout(sync,delay)
}
async function sync(){
 if(busy)return
 busy=true
 try{
 while(pending.size){
 const [k,body]=pending.entries().next().value
 const r=await fetch('/notes',{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(8000)})
 if(!r.ok)throw Error('HTTP '+r.status)
 const saved=await r.json()
 if(saved.id!==k || saved.note!==JSON.parse(body).note || saved.rating!==JSON.parse(body).rating)throw Error('Unconfirmed save')
 if(pending.get(k)===body)pending.delete(k)
 try{if(localStorage.getItem(keyFor(k))===body)localStorage.removeItem(keyFor(k))}catch{}
 }
 $('status').textContent='Saved locally ✓'
 }catch(e){
 $('status').textContent=pending.size+' pending · '+e.message+' · retrying…'
 schedule(3000)
 }finally{busy=false}
}
function save(rating=notes[id]?.rating||''){
 const body=JSON.stringify({id,...(notes[id]={rating,note:note.value})})
 pending.set(id,body)
 $('status').textContent='Saving…'
 try{localStorage.setItem(keyFor(id),body)}catch{$('status').textContent='Keep tab open until saved'}
 refresh();schedule()
}
for(const k of all){
 try{
 const body=localStorage.getItem(keyFor(k)),draft=JSON.parse(body)
 if(!draft||draft.id!==k)continue
 notes[k]=draft
 pending.set(k,body)
 }catch{}
}
if(pending.size){$('status').textContent='Recovering drafts…';schedule(0)}
note.oninput=()=>save()
window.addEventListener('online',()=>schedule(0))
window.addEventListener('beforeunload',e=>{
 if(pending.size){e.preventDefault();e.returnValue=true}
})
for(const r of ['Keep','Adjust','Remove']){const b=document.createElement('button');b.textContent=r;b.onclick=()=>save(notes[id]?.rating===r?'':r);$('ratings').append(b)}
const cache=new Map([['idle_loop.vrma',idle]])
function pause(p){playing=!p;$('play').textContent=p?'Play':'Pause'}
async function select(k){
 settings.select(k);id=k;const face=faces.includes(k),items=face?faces:poses
 if(items!==list){list=items;nav.replaceChildren();for(const f of list){const b=document.createElement('button');b.value=f;b.onclick=()=>select(f);nav.append(b)}}
 $('poses').className=face?'':'active';$('faces').className=face?'active':''
 $('name').textContent=label(k);note.value=notes[k]?.note||'';note.disabled=false;refresh()
 nav.querySelector('.active').scrollIntoView({block:'nearest'})
 sway?.restore();mix.stopAllAction();clip=null;t=0;view(0,face);pause(false)
 const file=face||k.startsWith('Music')?'idle_loop.vrma':k
 if(!cache.has(file))cache.set(file,await clipAt('/VRMA/'+file.slice(0,-5)))
 if(k!==id)return
 clip=cache.get(file)
 const showReturn=/^(react_|idle_vSign|idle_pantograph|wave_fast|idle_walk)/.test(k)
 $('seek').max=clip.duration+(showReturn?1.45:0)
 mix.clipAction(clip).reset().setEffectiveWeight(1).play()
 if(showReturn)mix.clipAction(idle).reset().setEffectiveWeight(0).play()
 mix.setTime(0)
 vrm.expressionManager.resetValues()
 if(face)vrm.expressionManager.setValue(k,1)
 sway=k.startsWith('Music')?new MusicSway():null
 vrm.update(0);vrm.springBoneManager?.reset()
}
$('poses').onclick=()=>select(poses[0]);$('faces').onclick=()=>select(faces[0])
for(const [key,d] of [['next',1],['prev',-1]])$(key).onclick=()=>select(list[(list.indexOf(id)+d+list.length)%list.length])
$('stamp').onclick=()=>{pause(true);note.value+=(note.value?'\n':'')+'['+t.toFixed(2)+'s] ';note.focus();save()}
$('play').onclick=()=>pause(playing);$('restart').onclick=()=>{t=0;pause(false)}
$('seek').oninput=e=>{pause(true);t=+e.target.value}
const initialPose=new URLSearchParams(location.search).get("pose")
await select(poses.includes(initialPose)?initialPose:poses[0])
let last=performance.now()
render.setAnimationLoop(now=>{
 const dt=Math.min(.08,(now-last)/1000)*+$('speed').value;last=now
 if(!clip)return
 const duration=+$('seek').max,walk=id==='idle_walk.vrma'
 if(playing)t=(t+dt)%duration
 restoreTail(vrm)
 vrm.scene.rotation.y=Math.PI+(walk?Math.PI/2*T.MathUtils.smoothstep(Math.min(t,clip.duration-t),0,clip.duration/6):0)
 const end=clip.duration
 sway?.restore()
 if(duration>end){
  const blend=T.MathUtils.smoothstep(t,end,end+.45)
  mix.clipAction(clip).setEffectiveWeight(1-blend)
  mix.clipAction(idle).setEffectiveWeight(blend)
 }
 mix.setTime(sway?0:Math.min(t,clip.duration-.00001))
 if(t>end){mix.clipAction(idle).time=t-end;mix.update(0)}
 if(sway){const ms=t*1000,beat=Math.floor(ms/500);sway.update(vrm,{active:true,beat,intervalMs:500,lastBeatAt:beat*500,updatedAt:ms},{enabled:true,now:ms,delta:playing?dt:0})}
 if(!faces.includes(id))settings.apply(vrm.expressionManager,t,end)
 vrm.update(playing?dt:0);if(id.includes("sit"))floorTail(vrm)
 else if(id==='idle_loop.vrma'||sway)swayTail(vrm,t)
 if(cam.zoom<=1.05)alignFloor(vrm.scene,cam,stage.clientHeight)
 else cam.updateProjectionMatrix()
 render.render(scene,cam)
 $('seek').value=t;$('time').textContent=t.toFixed(2)+' / '+duration.toFixed(2)
})
}
main().catch(e=>$('name').textContent=e.message)
