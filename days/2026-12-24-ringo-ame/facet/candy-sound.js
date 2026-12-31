import {Vector3} from 'three/webgpu';
import {sugarMixer,voices} from './sound-mix.js';
import {candyTakes} from './ai-sound.js';
import {coatingTone,fractureType} from './fracture-sound.js';

import {contactTone} from './contact-sound.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const span=c=>Math.max(1,c.part.radius*76);
const key=p=>p.hit+'/'+p.id;
const seed=c=>c.batch.id*173+c.id*37;

// Observe the existing coating and collision logs. All distances in the
// solver are in units of one fruit radius (38 mm), masses in grams.
export function candySound(ctx,hz,rig,fruit,camera,outer,caption){
  const temp=new Vector3(),depths=new WeakMap(),last=new Map();
  const takes=candyTakes();
  let audio,mixer,previous=-1,enabled=true,pieces=0;
  const timbre=document.getElementById('timbre');
  let mode=ctx.set.soundMode==='synth'?'synth':'ai';
  let choices=[];
  const button=document.createElement('button');
  button.id='sound';
  button.setAttribute('aria-label','飴の音');
  button.setAttribute('aria-pressed','true');
  caption(button,'音を消す','title');
  button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">'+
    '<path d="M3 9h4l5-4v14l-5-4H3z"/><path class="on" d="M15.6 8.5a5.4 5.4 0 0 1 0 7M18.6 5.8a9.3 9.3 0 0 1 0 12.4"/>'+
    '<path class="off" d="m16.2 9.6 5 5m0-5-5 5"/></svg>';
  document.querySelector('#gallery .tools').prepend(button);
  const test=ctx.set.soundTest;
  function output(event){
    if(mixer.size>=16&&event.kind!=='crack'&&!event.primary)return;
    if(mode==='ai')event=takes.voice(event,pieces);
    // Fruit and stick bypass the fragment limiter in voices().
    if(event.primary&&event.kind!=='pile'&&event.presence)event.gain*=event.presence;
    mixer.play(event,event.at);
    if(test)document.dispatchEvent(new CustomEvent('sugar-sound',{
      detail:{...event,mode,clock:ctx.clock,voices:mixer.size,now:audio.currentTime}
    }));
  }
  const mix=voices(output);
  function silence(){
    mixer?.stop();mix.reset();takes.reset();
  }
  function stop(){silence();last.clear();}
  if(timbre){
    const selector=document.createElement('div');
    selector.id='soundMode';
    selector.setAttribute('role','group');
    selector.setAttribute('aria-label','飴の音源');
    selector.setAttribute('aria-keyshortcuts','B');
    selector.innerHTML='<button data-sound="ai" title="AI音に切り替える（B）">AI音</button>'+
      '<button data-sound="synth" title="合成音に切り替える（B）">合成音</button>';
    timbre.append(selector);
    choices=selector.querySelectorAll('button');
    function showMode(){
      for(const item of choices)item.setAttribute('aria-pressed',String(item.dataset.sound===mode));
    }
    function choose(next){
      if(mode===next||button.disabled)return;
      // Do not rewind the contact log or replay a resting pair on a switch.
      silence();mode=next;showMode();
    }
    showMode();
    for(const item of choices)item.onclick=()=>choose(item.dataset.sound);
    document.addEventListener('keydown',e=>{
      if(e.code!=='KeyB'||e.repeat||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||
        document.querySelector('#options')?.open)return;
      choose(mode==='ai'?'synth':'ai');
    });
  }
  function reset(tick=-1){
    stop();previous=tick;
  }
  function unavailable(){
    enabled=false;button.disabled=true;button.setAttribute('aria-pressed','false');
    for(const item of choices)item.disabled=true;
    caption(button,'この環境では音を再生できません','title');
  }
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context)unavailable();
  const createContext=()=>new Context({latencyHint:'interactive'});
  // On first use the device query can block the input handler for several
  // frames. Do that work while the gallery is still loading. No mixer or
  // source is connected until a trusted gesture, including on direct orbit links.
  if(window.AudioContext&&!ctx.set.capture&&!document.hidden){
    try{
      const prepared=createContext();
      audio=prepared;
      prepared.suspend().catch(()=>{
        if(!mixer&&audio===prepared){audio=null;prepared.close().catch(()=>{});}
      });
    }catch{} // Browsers requiring a gesture for construction retry at unlock.
  }
  function unlock(){
    if(!enabled||document.hidden)return;
    try{
      if(!audio||audio.state==='closed'){audio=createContext();mixer=null;}
      if(!mixer)mixer=sugarMixer(audio);
      if(audio.state!=='running')audio.resume().catch(unavailable);
    }catch{unavailable();}
  }
  function gesture(e){
    if(e.isTrusted&&!e.target.closest?.('#sound')&&!e.repeat)unlock();
  }
  // Touch browsers may grant activation on pointerup instead of pointerdown.
  for(const type of ['pointerdown','pointerup','keydown','click'])document.addEventListener(type,gesture,true);
  button.onclick=()=>{
    enabled=!enabled;
    button.setAttribute('aria-pressed',String(enabled));
    caption(button,enabled?'音を消す':'音を出す','title');
    if(enabled)unlock();else stop();
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',stop);
  const ready=()=>mixer&&enabled&&!document.hidden&&!document.body.classList.contains('renew');
  // Read the actual film, once per sounding piece. The geometry is never edited.
  function depth(c){
    let d=depths.get(c.part);
    if(d!=null)return d;
    const h=c.part.geometry.attributes.filmMM;
    let sum=0,n=0;
    if(h)for(let i=0;i<h.count;i+=Math.max(1,Math.ceil(h.count/24))){
      const v=h.getX(i);
      if(v>0){sum+=v;n++;}
    }
    d=n?sum/n:1;
    depths.set(c.part,d);
    return d;
  }
  function pan(p,local=false){
    if(!p)return 0;
    if(Array.isArray(p))temp.fromArray(p);else temp.copy(p);
    if(local)temp.applyQuaternion(fruit.quaternion).add(fruit.position);
    temp.applyQuaternion(rig.quaternion).add(rig.position).project(camera);
    return Number.isFinite(temp.x)?clamp(temp.x*.69,-.76,.76):0;
  }
  const ear=new Vector3(),focus=new Vector3(),contact=new Vector3();
  function spatial(p,primary=false){
    if(!p)return {pan:0,presence:1};
    // Points in the solver are already outside the moving fruit. Only
    // apply the rig and the camera, including a visitor's current rotation.
    if(Array.isArray(p))contact.fromArray(p);else contact.copy(p);
    const toEye=v=>v.applyQuaternion(rig.quaternion).add(rig.position).applyMatrix4(camera.matrixWorldInverse);
    toEye(contact);toEye(focus.copy(fruit.position));
    const x=contact.x,y=contact.y,z=contact.z+18;
    const behind=clamp((focus.z-contact.z-.3)/.85,0,1);
    const cover=behind*clamp((1.05-Math.hypot(x-focus.x,y-focus.y))/.48,0,1);
    const screenX=contact.applyMatrix4(camera.projectionMatrix).x;
    return contactTone(x,y,z,screenX,cover,primary);
  }
  function coating(p,d,foot,world){
    ear.copy(p).applyQuaternion(fruit.quaternion).applyQuaternion(rig.quaternion)
      .transformDirection(camera.matrixWorldInverse);
    return coatingTone(p,ear,world?pan(world):pan(p,true),d,foot);
  }
  // The rolled lip has no skinMM. Sample its two facing surfaces in
  // the struck column, using the same 160/173 span as skirt.js.
  function lipDepth(col){
    const p=outer.attributes.position,i=(Math.floor(col)%256+256)%256;
    const a=160*257+i,b=173*257+i;
    return 38*Math.hypot(p.getX(a)-p.getX(b),p.getY(a)-p.getY(b),p.getZ(a)-p.getZ(b));
  }
  function strike(tick,id,hit,damage){
    if(!ready()||!damage.seams)return;
    const depth=(hit.foot&&Number.isFinite(hit.col)&&lipDepth(hit.col))||
      hit.skinMM||damage.depthMM||damage.nearMM||1;
    const pressure=clamp(Math.sqrt(hit.force/1.56),.48,1.15);
    const gain=(damage.strip?.136:damage.scored?.39:.54)*pressure;
    const at=audio.currentTime;
    mix.flush([{kind:'crack',tick,at,seed:id*397+Math.round(depth*73),depth,
      mm:damage.scored?10:15,fracture:fractureType(damage),gain,
      ...coating(hit.p,depth,hit.foot||damage.foot)}],at,1);
  }
  // These are individual, full-sized impacts. Keep them independent of
  // the grain/fragment burst limiter and of the original synth comparison.
  function tabletop(world,begin,tick,time){
    const wood=world.stick;
    for(let i=wood.impacts.length-1;i>=0;i--){
      const e=wood.impacts[i];
      if(e.tick<=begin)break;
      if(e.tick>tick||e.kind!=='floor')continue;
      const speed=e.down*.038;
      if(!(speed>.027))continue;
      const seat=wood.at(e.tick),root=world.root[e.tick];
      const axis=new Vector3(0,1,0).applyQuaternion(seat.q);
      // Seated poses are fruit-local. The free stick can hit either end.
      const point=seat.p.clone().addScaledVector(axis,e.free&&axis.y>0?-wood.half:wood.half);
      if(!e.free)point.applyQuaternion(root.q).add(root.p);
      const strength=clamp(Math.sqrt(speed/.76),.15,1.22);
      output({kind:'skewer',primary:true,tick:e.tick,at:time(e.tick),...spatial(point,true),speed,
        gain:(e.free?.25:.48)*strength,rate:(e.free?1.04:.94)+.06*strength});
    }
    const hits=world.appleHits;
    for(let i=hits.length-1;i>=0;i--){
      const e=hits[i];
      if(e.tick<=begin)break;
      if(e.tick>tick)continue;
      const strength=clamp(Math.sqrt(e.speed/.8),.17,1.18);
      output({kind:'apple',primary:true,tick:e.tick,at:time(e.tick),...spatial(e.point,true),speed:e.speed,
        gain:.73*strength,rate:.87+.08*strength});
    }
  }
  function frame(tick,seq,paused,tempo){
    const begin=previous;
    previous=tick;
    if(tick<begin||paused){
      if(tick<begin||mixer?.size)stop();
      return;
    }
    if(!ready()||tick===begin||tick-begin>hz*.21||audio.state!=='running')return;
    const now=audio.currentTime,list=[];
    const since=k=>k>begin&&k<=tick;
    const width=Math.min(.026,(tick-begin)/hz/Math.max(.23,tempo));
    const time=k=>now+width*(k-begin)/(tick-begin);
    if(mode==='ai')tabletop(seq.world,begin,tick,time);
    const items=seq.items;
    pieces=0;
    for(const item of items){
      const c=item.chip;
      if(c.frame>tick)continue;
      if(!item.split&&c.part.kind!=='dust')pieces++;
      const pos=c.track[0]?.p;
      if(since(c.frame)&&!item.split&&c.part.kind!=='dust'&&span(c)>2){
        const mm=span(c),d=depth(c);
        const area=Math.sqrt(Math.max(.001,c.part.area||.02)/.125);
        const gain=clamp(.49*(mm/20)**.32*d**.21*area**.51,.067,.69)*(c.fine?.54:1);
        list.push({kind:'peel',tick:c.frame,at:time(c.frame),seed:seed(c),depth:d,
          mm,gain,...coating(c.center,d,!!c.part.foot,pos)});
      }
      const land=c.fine?c.landing:c.landings?.at(-1);
      if(!since(land)||item.split||span(c)<1.7)continue;
      const k=land-c.frame,track=c.track,point=track[k]?.p;
      let speed;
      if(c.fine){
        const f=c.motion.flight,drop=f.drops?.findLast(d=>d.at<=k/hz);
        speed=.038*(drop?drop.drop.impact:(f.air(Math.max(0,f.land-1/hz))-f.air(f.land))*hz);
      }else{
        const prev=track[k-1]?.p,before=track[k-3]?.p??track[k-2]?.p;
        speed=prev&&before?(before.y-prev.y)*.038*hz/(track[k-3]?2:1):0;
      }
      if(!(speed>.032))continue;
      const mm=span(c),d=depth(c);
      const gain=clamp(.39*(mm/16)**.49*d**.22*(speed/.9)**.64,.025,.62)*(c.fine?.52:1);
      const loc=point??temp.copy(c.center).applyQuaternion(item.mesh.quaternion).add(item.mesh.position);
      list.push({kind:'land',tick:land,at:time(land),seed:seed(c)+land,depth:d,mm,speed,...spatial(loc),gain});
    }
    // A single curved edge can generate several manifolds, and an orbit
    // deflection also appears in the impact log. Keep one sound per pair.
    const contacts=new Map();
    function read(events,orbit=false,ground=false){
      for(let i=events.length-1;i>=0;i--){
        const e=events[i];
        if(e.tick<=begin)break;
        if(e.tick>tick)continue;
        const [a,b]=e.pair;
        const id=[key(a),key(b)].sort().join(':');
        const impulse=orbit?e.impulse*.038:e.impulse;
        if(!(impulse>0))continue;
        const group=contacts.get(id);
        if(!group)contacts.set(id,{e,ground,impulse,first:e.tick,end:e.tick});
        else{
          group.first=Math.min(group.first,e.tick);
          group.end=Math.max(group.end,e.tick);
          if(group.impulse<impulse)Object.assign(group,{e,ground,impulse});
        }
      }
    }
    read(seq.world.crossings);read(seq.world.ground,false,true);read(seq.world.deflections,true);
    if(last.size>128)for(const [id,k] of last)if(k<begin-hz*.077)last.delete(id);
    for(const [id,{e,ground,impulse,first,end}] of contacts){
      // Keep updating the last *physical* contact even when silent. A
      // support constraint may be solved on every tick for several seconds.
      const prior=last.get(id);
      last.set(id,end);
      if(first-prior<hz*.077)continue;
      const [a,b]=e.pair.map(p=>seq.history[p.hit-1]?.chips.find(c=>c.id===p.id));
      if(!a||!b)continue;
      const speed=impulse*(1/a.m.mass+1/b.m.mass);
      if(!(speed>(ground?.065:.012)))continue;
      const mm=Math.sqrt(span(a)*span(b)),d=(depth(a)+depth(b))/2;
      const gain=clamp(.245*(mm/16)**.38*d**.14*(speed/.25)**.46,.046,.42)*(ground?.7:1);
      let point=e.point;
      if(!point){
        const pa=a.track[e.tick-a.frame]?.p,pb=b.track[e.tick-b.frame]?.p;
        point=pa&&pb?temp.lerpVectors(pa,pb,.5):pa??pb;
      }
      list.push({kind:'pair',tick:e.tick,at:time(e.tick),seed:seed(a)+seed(b)+e.tick,
        depth:d,mm,speed,ground,id,...spatial(point),gain});
    }
    if(mode==='ai')takes.prepare(list,pieces);
    mix.flush(list,now,tempo);
  }
  return {strike,frame,reset};
}
