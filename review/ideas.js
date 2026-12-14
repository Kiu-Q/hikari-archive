const ideas=[
 ['Double peace','RInCA','Two peace signs with a playful smile.','https://twiman.net/user/1628584790692876288/illust/2064181187703194049'],
 ['Train stretch','fungus','Reach overhead with both eyes closed.','https://twiman.net/user/824640243273916417/illust/1916795213957468439'],
 ['Too loud','tomulyu81','Cover both ears with a startled blush.','https://x.com/tomulyu81/status/1780519610531639696'],
 ['Puzzled glance','なむ76','A sideways look and a tiny questioning mouth.','https://x.com/767676na/status/1779497926601162924'],
 ['Three angles','NatuHimawari','Choose a head angle or gaze from the sketches.','https://pawoo.net/%40himawari014/114505725689064529'],
 ['Victory','兎月','Hands raised with a confident look.','https://twiman.net/user/876753350439469057/illust/1918976396824564085']
]
const dialog=document.querySelector('dialog')
document.querySelector('#ideas').onclick=()=>dialog.showModal()
async function load(){
 const notes=await (await fetch('/notes')).json()
 for(const [i,[title,artist,detail,url]] of ideas.entries()){
  const id='round2idea0'+(i+1),card=document.createElement('div')
  card.innerHTML='<strong></strong><p></p><a target="_blank" rel="noopener noreferrer"></a><select><option>Unselected</option><option>Pose</option><option>Expression</option><option>Both</option></select><small></small>'
  card.querySelector('strong').textContent='0'+(i+1)+' · '+title
  card.querySelector('p').textContent=detail
  const link=card.querySelector('a');link.href=url;link.textContent=artist+' ↗'
  const sel=card.querySelector('select'),status=card.querySelector('small')
  sel.setAttribute('aria-label',title);sel.value=notes[id]?.note||'Unselected'
  sel.onchange=async()=>{
   sel.disabled=true;status.textContent='Saving…'
   try{
    const r=await fetch('/notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,note:sel.value,rating:sel.selectedIndex?'Keep':''})})
    if(!r.ok)throw Error()
    status.textContent='Saved ✓'
   }catch{status.textContent='Retry selection'}finally{sel.disabled=false}
  }
  dialog.append(card)
 }
}
load()
