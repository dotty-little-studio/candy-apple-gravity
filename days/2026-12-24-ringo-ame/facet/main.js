import {bindField} from './field-input.js';
import {study} from './colors/pigment.js';
import {lighting} from './colors/orbit-lights.js';
import {colorControls} from './colors/controls.js';
import {floorStudy} from './floor-study.js';
import {gallery,isGallery,caption} from './gallery.js';
import {tableQuiet} from './after-orbit.js';
import {exhibitLens,revealRing,inReach} from './exhibit-lens.js';
import {entranceFloor,belowReleased} from './room-motion.js';
import {candySound} from './candy-sound.js';
import {frameTipReturn} from './tip-landing.js';
import {skewerFrame} from './skewer-frame.js';
import {uniform} from 'three/tsl';
import {daylight,upperPane} from './daylight.js';
import {passage,circle} from './passage.js';
import {rollingHistory} from './memory-window.js';
import {fingerPicker,touchShard,slide,motion} from './finger.js';
import {beginArc,traceArc} from './arc.js';
import {frameOrbits} from './orbit-camera.js';
import {returning,releaseView} from './orbit-return.js';
import {followThrow} from './handoff.js';
import {exampleBrush} from './brush.js';
import * as T from 'three/webgpu';
import {cast,setLens,floatingView,magnification,depthPerUnit,freeWeight} from './pursuit.js';
import {coatingHistory} from './progress.js';
import {fractureFaces} from './fracture-faces.js';
import {impactLight} from './impact-light.js';
import {facetCuts} from './facets.js';
import {glass} from './optics.js';
import * as sunTake from './sun-take.js';
import {refraction} from './prism.js';
import {windowLight} from './window.js';
import {tableContact} from './contact.js';
import {tabletop} from './table.js';
import {aperture} from './aperture.js';
import {run} from '../../../shared/runtime.js';
import {createApple} from './model.js';

import {pieces,hinge} from './shell.js';
import {impactTime} from './impact-time.js';
import {finish} from './finish.js';
import {flightBatch,flightPool,crumbs} from './flight.js';
import {subdivide,grainFocus} from './grains.js';
import {placeGrain} from './grain-orbit.js';
import {sequence,example,tabletopExample} from './sequence.js';
import {sensePressure,isFlick,stroke,pickSugar,exposedEdge,shellPicker} from './touch.js';
import {ready,sample,hz,duration,floorHeight} from './dynamics.js';
import {dial,spindle,heading,yaw,loosen} from './turn.js';
import {pickupFrames} from './input-frames.js';
import {returnGuide} from './return-guide.js';
import {onFilm,visibleSpot,rotationGoal} from './rim-touch.js';
import {trimSkirt} from './skirt.js';
import {woodenHandle} from './wood-view.js';

const V=T.Vector3,Q=T.Quaternion,{clamp,smoothstep}=T.MathUtils;
// A discarded fracture owns the geometry and mesh, but shares its materials.
// In r187 geometry disposal drops the attribute buffers. The mesh's separate
// dispose event removes the RenderObject and its material/light listeners.
function disposePiece(mesh){
  mesh.geometry.dispose();
  mesh.dispose();
}

// Share one WebGPU vertex buffer so the raised glass stays within
// the eight available slots, including the warm-up triangle.
function liftAttributes(g,count,release){
  const data=new T.InterleavedBuffer(new Float32Array(count*5),5);
  const lift=new T.InterleavedBufferAttribute(data,4,0);
  const detach=new T.InterleavedBufferAttribute(data,1,4);
  for(let i=0;i<count;i++)detach.setX(i,release);
  g.setAttribute('lift',lift);
  g.setAttribute('detach',detach);
  return lift;
}
// The runtime precompiles visible meshes once, before the first update.
// Supply missing material layouts on a single unrendered triangle. No
// practice hit, no pre-broken geometry or changes to the user's history.
function prime(scene,materials){
  const g=new T.BufferGeometry(),group=new T.Group();
  for(const [name,size] of Object.entries({position:3,normal:3,uv:2,woodPosition:3,filmMM:1,bruise:1,
      bodyIndex:2,traceInfo:2,timing:3,relief:3,crackArm:4,crackTurn:4,crackWall:3,recoil:1,sunColor:4,lipField:4})){
    g.setAttribute(name,new T.BufferAttribute(new Float32Array(size*3),size));
  }
  liftAttributes(g,3,0);
  g.setIndex([0,1,2]);
  for(const m of new Set(materials.flat(Infinity))){
    const mesh=new T.Mesh(g,m);
    mesh.frustumCulled=false;
    group.add(mesh);
  }
  scene.add(group);
  return {group,dispose(){group.removeFromParent();g.dispose();}};
}
const $=id=>document.getElementById(id);
const powers=[.54,1,1.56],lead=.9,end=duration+lead;
const prompts=['そっと触れてひびを入れる　／　もう一度で剥がす',
  '軽く触れて縁を浮かす　／　浮いた面を押すと剥がれる',
  'タップで割る　／　ひびの端を弾いて剥がす　／　長押しでスロー'];
const holdMS=135,repeatMS=360;
function preparing(text){
  if(!isGallery)return;
  performance.mark('sugar/'+text);
  caption($('entry').querySelector('p'),text);
}
function unavailable(){
  if(!isGallery)return;
  document.body.classList.add('preparing');
  caption($('entry').querySelector('p'),'描画を続けられませんでした');
  caption($('reload'),'開き直す');
  $('reload').hidden=false;
  $('reload').onclick=()=>location.reload();
}
if(isGallery)addEventListener('art-lost',unavailable);
preparing('光を整えています');
run(async ctx=>{
  await ready;
  preparing('リンゴに飴をかけています');
  const {scene,camera,fruit,apple,stick,shell,inner,outer,offset,ior,mm,dye,shellField}=createApple(ctx);
  preparing('日差しを調整しています');
  const {canvas,set}=ctx,rig=new T.Group(),coating=new T.Group(),loose=new T.Group();
  const pane=isGallery?uniform(0):null;
  const exposure=isGallery?lighting():null;
  const paint=finish(apple,shell,dye),room=windowLight(pane?upperPane(pane):undefined,exposure);
  const wood=woodenHandle(rig,fruit,stick,apple,shell);
  const frameSkewer=skewerFrame(camera,rig,fruit,stick,hz);
  room.illuminate(apple,shell,stick);
  const sugar=glass(ior,dye,shell,shellField,set.bend??1,room);
  ctx.renderer.initTexture(sugar.map);
  ctx.renderer.initTexture(sugar.poses.tex);
  const stageLight=isGallery?daylight(room,sugar,pane):null;
  const archive=isGallery?rollingHistory(hz):null;
  const floor=floorHeight(outer),seat=tableContact(fruit,floor);
  let floorCorrection=0;
  const table=tabletop(rig,floor,fruit,ior,dye,room,wood,floorStudy?.finish),pool=table.update;
  const faces=fractureFaces(shell.material);
  const impact=impactLight(faces.age,sugar.daylight);
  const skinBase=apple.material.colorNode;
  const prism=refraction(apple,fruit,rig,ior,dye,table.enabled,room,ctx.renderer);
  stageLight?.receiver(apple,skinBase);
  if(exposure){
    exposure.receivers(room,apple,stick,paint);
    ctx.setLight=exposure.select;
  }
  const slit=aperture(faces.age,sugar.daylight,dye);
  // The interactive warm-up compiles actual fracture and flight batches.
  // Avoid compiling them a second time on a dummy triangle at start-up.
  const scripted=new URLSearchParams(location.search).has('t')||set.demo;
  const preflight=!scripted&&set.warm!==false;
  const extra=preflight?[apple.material,stick.material,table.wall.material]:
    [paint.candy,paint.rest,paint.held,faces.material,sugar.layers];
  let primed=prime(scene,[...extra,table.material,table.plane.material,
    impact.material,slit.material,sugar.raised,sugar.soft.mesh.children.map(p=>p.material)]);
  let pair=null,macro=!!set.macro,tracking=false,largest=null,bare=false,grains=null;
  const focus=new V();
  function detail(value){
    macro=value;
    $('macro').setAttribute('aria-pressed',String(value));
    $('macro').textContent=value?'全体に戻る':'割れ目を拡大';
  }
  function followPiece(value){
    tracking=value;
    $('chase').setAttribute('aria-pressed',String(value));
    $('chase').textContent=value?'全体に戻る':'破片を拡大';
    if(value)detail(false);
  }
  $('chase').onclick=()=>{pairOff();followPiece(!tracking);hint();};
  $('macro').onclick=()=>{pairOff();followPiece(false);detail(!macro);hint();};
  scene.add(rig);rig.add(fruit,loose);fruit.add(apple,shell,stick,coating);
  scene.remove(scene.children.find(o=>o.isMesh));
  scene.add(table.wall,sugar.soft.mesh);
  sugar.aperture.value=set.softFocus===false?0:1;
  const sphere=new T.Raycaster(),pick=shellPicker(shell),skin=shellPicker(apple);
  let tour,ui;
  let sound;
  const throwStudy=document.documentElement.getAttribute('data-belt')==='throw';
  if(study&&new URLSearchParams(location.search).get('belt')==='1')document.documentElement.setAttribute('data-belt','');
  let enterBelt=!scripted&&(set.belt===true||document.documentElement.hasAttribute('data-belt'));
  const viewing=()=>document.body.classList.contains('viewing');
  function view(on){
    if(scripted)return;
    $('settings').open=false;
    document.body.classList.toggle('viewing',on);
    document.activeElement?.blur();
  }
  $('view').onclick=()=>view(true);$('restore').onclick=()=>view(false);
  let fixed=set.fixed??true,level=set.level??2,slow=false,paused=false,phase='idle';
  const tempo=impactTime();
  const autoSlow=$('autoSlow');
  autoSlow.checked=set.autoSlow??true;
  autoSlow.onchange=()=>{if(!autoSlow.checked&&tempo.automatic)tempo.start();};
  function startHitTime(h,held,delay=0,replay=false){
    if(held){
      if(!tempo.held)tempo.start(true);
    }else if(autoSlow.checked&&!slow&&!scripted&&h.press&&!h.drag&&!h.fromTurn&&!h.assist){
      // One slow beat leads a run of taps. On replay the last hit can
      // still be inspected at its normal C timing.
      if(h.repeat&&!replay){
        // Transfer the current speed to C's release curve once. More
        // taps during the recovery must not restart that curve.
        if(tempo.automatic){tempo.hold();tempo.release();}
        return;
      }
      // The leading edge of a tall arch can still eclipse the fruit at
      // release. Let it turn into profile before the second slow beat.
      const cue=h.cue;
      tempo.impact(delay,cue?.profile&&cue.plate!=null?{...cue,plate:cue.plate+.035}:cue);
    }else tempo.start();
  }
  const wheel=dial();
  let initialYaw=0,until=end,carry=0,orbitDemo=false;
  function durationTo(s){
    until=s;
    $('time').max=String(s);
  }
  let t=0,clock=null,gesture=null,hit,tracks,pose,zoom=1;
  $('film').value=String(mm);
  $('badge').textContent='飴の調整　'+mm.toFixed(2)+' mm';
  function tint(value){
    dye.value=value;
    $('dye').value=String(value);
    $('tint').textContent=(value/1.45).toFixed(2)+' 倍';
  }
  tint(dye.value);
  $('dye').oninput=e=>tint(+e.target.value);
  $('bend').checked=!!sugar.deflection.value;
  $('bend').onchange=e=>{sugar.deflection.value=+e.target.checked;};
  function lightControls(on,focus){
    table.enabled.value=+on;
    prism.concentrate.value=+focus;
    $('caustic').checked=!!on;
    $('concentrate').disabled=!on;
    $('concentrate').checked=!!focus;
  }
  lightControls(set.caustic??true,set.concentrate??true);
  $('caustic').onchange=$('concentrate').onchange=()=>lightControls($('caustic').checked,$('concentrate').checked);
  function changeFilm(value,color){
    const url=new URL(location.href);
    url.searchParams.set('film',value);url.searchParams.set('dye',color);
    if(autoSlow.checked!==(set.autoSlow??true))
      url.searchParams.set('set',JSON.stringify({...set,autoSlow:autoSlow.checked}));
    location.assign(url.href);
  }
  $('film').onchange=e=>changeFilm(e.target.value,dye.value);
  $('defaults').onclick=()=>{
    switchField(0);
    autoSlow.checked=true;
    $('bend').checked=true;sugar.deflection.value=1;
    lightControls(true,true);
    if(mm===1)tint(1.45);else changeFilm(1,1.45);
  };
  const seed=set.seed??26;
  const history=coatingHistory(inner,outer,seed);
  const seq=sequence(inner,outer,stick.position.x,floor,seed);
  const groups=seq.history,all=seq.items,drawn=[];
  const flights=flightPool(loose,sugar.layers,sugar.poses);
  let gravity=1,orbiting=false,explicitCamera=set.fixed!=null;
  let prying=false,watchWood=false,tipStudy=false,woodCue='';
  const grips=[];
  // Once the last patches separate, the original shell is wider than the
  // visible silhouette. Occlude loose glass with only the remaining film.
  function cover(ray,matrixWorld=fruit.matrixWorld){
    const rest=current?.panels;
    if(!rest||!rest.length&&!finished)return pick(ray,matrixWorld);
    if(!rest.length)return;
    const film=onFilm(ray,{matrixWorld},rest);
    if(film)return {distance:ray.ray.origin.distanceTo(film.p.applyMatrix4(matrixWorld))};
  }
  const pickChip=fingerPicker(canvas,camera,rig,fruit,stick,all,skin,cover);
  const presses=!scripted&&set.capture!==true?pickupFrames(canvas,camera,rig,fruit,stick,all,skin,cover):null;
  let practice=false,reviewEnd=-1,throwView;
  const review=$('review');
  const reviewing=()=>t<reviewEnd;
  const timeScale=()=>slow||reviewing() ? .25 : 1;
  function recentContact(){
    if(!tracks||gravity!==0||pair||grains||tracking||macro||opening)return;
    const events=seq.world.interaction.contacts;
    for(let i=events.length-1;i>=0;i--){
      const e=events[i];
      if(e.tick<tracks.epoch)break;
      if(e.tick>shownTick||!(e.transfer||e.impulse>.035))continue;
      // A ricochet often makes several short contacts. Start on the
      // first change of subject and keep the last turn in the replay.
      let first=e;
      for(let j=i-1;j>=0;j--){
        const a=events[j];
        if(a.tick<Math.max(tracks.epoch,e.tick-.7*hz))break;
        if(a.stroke===e.stroke&&a.transfer)first=a;
      }
      return {first,end:e.tick};
    }
  }
  // This optional replay reads existing poses. Leave both the C cue and
  // the user's persistent slow-motion switch unchanged in normal play.
  review.onclick=()=>{
    const last=recentContact();
    if(!last||gesture)return;
    const e=last.first;
    const at=lead+(e.tick-tracks.epoch)/hz;
    const from=e.transfer?lead+(e.stroke-tracks.epoch)/hz-.12:at-.24;
    seek(Math.max(lead,at-.62,Math.min(at-.24,from)));
    const tail=e.transfer ? .87+(last.end-e.tick)/hz : .32;
    reviewEnd=Math.min(until,at+tail);
    setPause(false);hint();
  };
  const readyToFlick=1.7;
  const flightSeconds=12;
  function indicate(g,attraction=false){
    gravity=g;orbiting=attraction;
    $('earth').setAttribute('aria-pressed',String(g>0));
    $('float').setAttribute('aria-pressed',String(g===0&&!orbiting));
    $('attract').setAttribute('aria-pressed',String(orbiting));
    $('earth').querySelector('.unit').textContent=g>0&&g<1?g.toFixed(2)+' G':'1 G';
    $('fieldStrength').value=g;
    $('fieldValue').textContent=orbiting?'りんご重力':g.toFixed(2)+' G';
  }
  function eventTick(){
    return seq.align(Math.max(0,Math.ceil(shownTick-1e-7)));
  }
  function switchField(value,attraction=false,launch=false){
    const g=clamp(+value,0,1);
    if(!Number.isFinite(g)||g===gravity&&attraction===orbiting&&!launch)return;
    presses?.invalidate();gripDirty=true;
    const lift=gravity>0&&g===0;
    orbitDemo=false;
    // The canvas still owns its pointer when another hand changes fields.
    // A held shard survives both weightless modes. On return to the stone
    // release it without a flick. Never carry an orbit stroke across modes.
    if(gesture?.finger&&!gesture.sweeping&&!g)gesture.arc=null;
    else if(gesture?.finger||gesture?.arc)finishGesture(null,true);
    reviewEnd=-1;
    const atEnd=paused&&t>=until-1e-6;
    trimFuture();
    const tick=eventTick();
    let low=Infinity;
    if(gravity===0&&g>0){
      // Powder is integrated separately. Include it when choosing a safe
      // level for the returning table, even after a rewind.
      for(const o of drawn)if(o.released&&(o.parent||o.chip.fine)){
        const center=o.parent?o.m.center:o.chip.center;
        const bottom=center.clone().applyQuaternion(o.mesh.quaternion).y+o.mesh.position.y-o.part.radius;
        // A missing sample may not place the shared floor or light source.
        if(Number.isFinite(bottom))low=Math.min(low,bottom);
      }
    }
    if(phase==='idle'&&gravity===0&&g>0&&exhibit&&!launch)entry.land(rig,ctx.clock);
    if(g!==gravity)seq.gravity(tick,g,low,floorCorrection);
    if(lift)entry.lift(seq.field.stages.at(-1),ctx.clock);
    if(seq.orbitAt(tick)!==attraction)seq.orbit(tick,attraction);
    if((gravity===0)!==(g===0))exposure?.changeRoom(g===0,paused&&!atEnd,ctx.clock);
    indicate(g,attraction);
    // The other hand may enable orbits while this one holds a shard.
    // Only new curvature, measured from here, can turn into a sweep.
    if(attraction&&gesture?.finger)
      gesture.arc=startArc({clientX:gesture.px,clientY:gesture.py});
    // Switching fields is a timed action even before the first strike.
    // It must not require picking up the skewer to make the floor recede.
    if((lift||launch)&&phase==='idle'){
      wheel.stop();seq.start(initialYaw);
      pose=idle();phase='play';t=lead;shownTick=0;clock=null;
      $('transport').hidden=false;
      $('duet').hidden=$('tableDemo').hidden=$('grainDemo').hidden=true;
    }
    if(gesture?.turn&&g<1){
      // Transfer the tabletop twist at the current fingertip, without
      // replaying its travel as a pull or adding a release impulse.
      const {id,px,py,stamp}=gesture;
      takeStick({pointerId:id,clientX:px,clientY:py,timeStamp:stamp},handle());
    }
    if(gesture?.carry&&g>0){
      gesture.goal.y=Math.max(gesture.goal.y,seq.stageAt(tick).level-floor-.02);
    }
    if(g===0&&(pair?.ground||grains))pairOff();
    if(!explicitCamera&&g<1)follow(true);
    if(phase==='play'){
      durationTo(Math.max(until,t+(g===1?2.4:flightSeconds)));
      if(atEnd)setPause(false);
    }
    if(tracks){tracks.grainFocus=null;$('grains').hidden=true;}
    hint();
  }
  bindField($('earth'),()=>switchField(1));
  bindField($('float'),()=>switchField(0));
  bindField($('attract'),()=>switchField(0,true));
  $('fieldStrength').oninput=e=>switchField(e.target.value);
  $('moon').onclick=()=>switchField(.16);
  // Exercise the hot geometry and WASM paths on a disposable film before
  // receiving input. Its world, coverage, meshes and RNG never enter play.
  if(preflight){
    preparing('飴の割れ方を確かめています');
    const i=70*257+76;
    const p=new V().fromBufferAttribute(outer.attributes.position,i);
    const n=new V().fromBufferAttribute(outer.attributes.normal,i);
    const shear=new V(.82,-.51,0).projectOnPlane(n).normalize();
    const h={p,n,shear,dir:n.clone().negate(),v:new V(),w:new V()};
    const net=history.advance(h,powers[2]);
    const warm=pieces(net,powers[2],1);
    facetCuts(warm,h,seed);
    const batch=seq.world.add(warm,h,powers[2],seed);
    seq.world.advance(42);
    const temp=warm.map(part=>({mesh:{geometry:part.geometry},part,
      chip:!part.residue&&batch.chips.find(c=>c.id===part.id)}));
    // The atlas is already allocated. Upload just this trial's rows.
    sugar.build(temp,false,false,ctx.renderer);
    // A material-only compile misses the actual vertex layouts and
    // viewport texture passes. Run a representative draw offscreen once.
    const renderer=ctx.renderer;
    const offscreen=new T.RenderTarget(48,48,{type:renderer.getOutputBufferType(),samples:renderer.samples});
    const test=new T.Scene(),lens=new T.OrthographicCamera(-1,1,1,-1,.1,10);
    lens.position.z=3;
    // Submit both sets together. The table is hidden at 0 G, so compiling
    // only visible meshes leaves a blocking pipeline for the first landing.
    test.add(primed.group);
    const bevel=faces.build(net);
    test.add(bevel);
    let layer=0;
    for(const item of temp){
      const {part,chip}=item;
      const m=part.id<0?paint.held:part.residue?paint.rest:
        chip&&layer<3?sugar.layers[layer++]:paint.candy;
      const mesh=item.mesh=new T.Mesh(part.geometry,m);
      if(chip){
        mesh.renderOrder=4+((chip.id+layer)%3);item.released=true;
      }else test.add(mesh);
    }
    const warmFlight=flightBatch(test,temp.filter(i=>i.chip),sugar.layers,sugar.poses,0);
    warmFlight?.update();sugar.poses.update(renderer,temp.length);
    try{
      renderer.setRenderTarget(offscreen);
      preparing('光の屈折を準備しています');
      await renderer.compileAsync(test,lens);
      primed.group.removeFromParent();
      preparing('光を飴に通しています');
      renderer.render(test,lens);
      await renderer.backend.device?.queue.onSubmittedWorkDone();
    }finally{
      // Retain all prepared materials through the runtime's initial pass.
      scene.add(primed.group);
      renderer.setRenderTarget(null);offscreen.dispose();
      warmFlight?.dispose();
      bevel.geometry.dispose();
      for(const part of warm)part.geometry.dispose();
    }
    history.reset();seq.reset();
  }
  let hits=0,current=null,shownTick=0,runStart=0,examplePending=false;
  let profile={},visualFrame=0,opening=null;
  let guiding=false,mark=null,finished=false;
  const parked=()=>current&&current!==tracks&&shownTick<tracks.epoch-1e-6;
  const panels=()=>opening?.panels??(parked()?current:tracks)?.panels;
  function clearGuide(){
    if(guiding)wheel.stop();
    guiding=false;mark=null;$('spot').hidden=true;
  }
  function locate(){
    const list=panels();
    if(!list?.length)return;
    return visibleSpot(list,fruit,camera,canvas,skin,handle());
  }
  function aim(){
    if(gesture||opening)return;
    const list=panels();
    if(!list?.length)return;
    clearGuide();trimFuture();
    detail(false);followPiece(false);pairOff();
    // A curved shard can face downward or sit behind another lip even
    // when its centre points at the lens. Probe actual picking rays in
    // candidate poses before committing any motion to the timeline.
    const goal=rotationGoal(list,fruit,rig),start=fruit.quaternion.clone();
    let angle=goal;
    try{
      for(const offset of [0,.63,-.63,1.26,-1.26,1.88,-1.88,2.51,-2.51,Math.PI]){
        const a=goal+offset;
        fruit.quaternion.copy(start).premultiply(yaw(a));
        if(locate()){angle=Math.atan2(Math.sin(a),Math.cos(a));break;}
      }
    }finally{
      fruit.quaternion.copy(start);fruit.updateWorldMatrix(true,true);
    }
    wheel.aim(angle);
    guiding=true;setPause(false);hint();
  }
  function updateGuide(){
    if(guiding&&!wheel.moving){
      guiding=false;mark=locate()?.p??null;hint();
    }
    const spot=$('spot');
    if(!mark)return;
    const q=mark.clone().applyMatrix4(fruit.matrixWorld).project(camera);
    spot.style.left=(.5+.5*q.x)*canvas.clientWidth+'px';
    spot.style.top=(.5-.5*q.y)*canvas.clientHeight+'px';
    spot.hidden=false;
  }
  $('look').onclick=aim;
  // Do small pieces of the next split in gaps between frames. Any new
  // cut invalidates the work; only the exact preceding film is reusable.
  function prefetch(group){
    const partial=()=>{
      if(tracks!==group||opening||history.finish)return;
      if(!history.prepare(hits>=20?6:3.5))later();
    };
    const later=()=>hits>=20?setTimeout(partial,0):window.requestIdleCallback?requestIdleCallback(partial,{timeout:55}):setTimeout(partial,12);
    setTimeout(partial,hits>=19?0:300);
  }
  function flush(){
    if(!opening)return;
    const front=opening;
    opening=null;
    fruit.remove(front.mesh);
    front.finish();
  }
  const woodPhase=()=>wood.free?'loose':wood.state.wear>=.72?'pull':wood.state.wear>.25?'rock':'start';
  function woodControls(){
    $('wood').hidden=!!(pair||macro||grains||tracking);
    $('tipDrop').hidden=phase!=='idle'||prying;
    const toggle=$('wiggle');
    toggle.setAttribute('aria-pressed',String(wood.free?watchWood:prying));
    caption(toggle,wood.free?(watchWood?'全体に戻る':'串を追う'):(prying?'抜く操作を終える':'串を抜く'));
    caption(toggle,wood.free?'抜けた串と全体の表示を切り替えます':'串をつかんで左右にゆすり、先端の方へ引きます','title');
    if(wood.free)prying=false;
    woodCue=woodPhase();
  }
  function hint(){
    woodControls();
    const report=opening?.report??(parked()?current:tracks)?.report;
    const left=report?.damage?.remaining;
    const lastArc=orbiting&&seq.field.sweeps.findLast(e=>e.tick<=shownTick)?.s;
    $('orbitDemo').hidden=!!hits||phase!=='idle';
    $('peel').hidden=!hits||left===0||!!(pair||tracking||grains);
    $('look').hidden=left==null||!left||!!(pair||tracking||grains);
    caption($('peel'),left==null?'縁から剥がす':left===1?'最後の一片':'次の縁を剥がす');
    $('retryFinger').hidden=!practice||hits!==1||gravity!==0||!!(tracking||pair||macro||grains)||paused&&Math.abs(t-readyToFlick)<.001;
    $('hint').textContent=orbitDemo?'飴を順に剥がしています　／　触れると自分で操作できます':
      gesture?.wood&&wood.free?'好きな方向に払って串を放す':
      prying||gesture?.wood?(woodCue==='pull'?'緩みました　／　串の先端に向かって引く':
        woodCue==='rock'?'もう少し左右にゆすってから引く':'串をつかんで左右にゆする　／　先端に向かって引く'):
      gesture?.carry&&orbiting?'ゆっくり運ぶとついてきます　／　速く引くと離れます':
      gesture?.carry?'串を動かし、そっと離すと漂います':
      gesture?.arc?.claimed?'そのまま同じ向きに、もうひとまわり':
      gesture?.finger&&orbiting&&gesture.finger.item?.chip.orbit?.band?'流れと逆に素早く払う　／　ゆっくり払うと減速':
      gesture?.finger?(orbiting?'外へ強く弾くと離れます　／　リンゴへ弾くと戻ります':'短く払うと一片を弾く'):
      wood.free&&!hits?'抜けた串をつかんで動かす　／　赤い飴をタップ':
      tipStudy&&!hits?'串先の着地　／　直前を再演で最初から見る':
      mm===1&&practice&&hits===1&&paused&&gravity===0&&Math.abs(t-readyToFlick)<.001?'左の破片を短く右上に弾く　／　触れると動き出します':
      orbiting&&!hits?'赤い飴を割ると、剥がれた片が回り始めます':
      gravity===0&&!hits&&!seq.lifted?'赤い飴をタップ　／　串をつかんで動かす':
      gravity<1&&paused&&t>=until?'再生で続ける　／　重力を切り替えるとその場から再開':
      gravity===0&&!hits?'串をつかんで動かす　／　赤い飴をタップ':
      guiding?'残った飴を手前に回しています':
      mark?'白い印のところに飴が残っています':
      gesture?.pulling?'そのまま、赤いところをなぞってください':
      wheel.grip?'左右に動かして、割りたい面を手前に':
      tempo.held?'指を離すと元の速さに戻ります':
      grains?'長押しで粉の落ちるところをゆっくり見る':
      pair&&paused&&t<end?pair.ground?'中央の小片に注目　／　長押しでゆっくり見る':'長押しで衝突をゆっくり見る':
      pair||tracking?'長押しで減速　／　着地後は長押しで再演':
      orbiting&&all.length&&hits===1?'外へ強く弾くと離れます　／　リンゴへ弾いて戻す':
      throwStudy&&paused&&hits===10&&lastArc?.axis?'手前の大きな一片を左に素早く払う':
      lastArc?.power?'円くなぞると、乱れた帯がまたまとまります':
      all.length&&left===0&&lastArc?.axis?'手前の一片を流れと逆向きに弾く':
      all.length&&left!==0&&lastArc?.axis?
        '残った赤い飴を、帯に沿って、または逆向きに払う':
      orbiting&&all.length?'円くなぞると帯に　／　破片を上下に弾くとほどけます':
      gravity===0&&all.length?'破片を短く弾く　／　りんご重力で公転':
      left===0&&wood.free?'飴がすべて離れました　／　串をつかんで動かす':
      left===0?(finished?'飴がすべて離れました　／　串で回して眺められます':'最後の一片が離れます'):
      left!=null?'残り '+left+' か所　／　'+(bare?'果皮です。赤い縁をなぞってください':'赤い飴をタップ、またはなぞって剥がす'):
      bare?'ここは果皮です。残っている飴の縁に触れてください':
      report?.damage.partial?'片側が残っています　／　浮いた縁にもう一度触れてください':
      report?.damage.connected?'ひびがつながり、間の飴が一枚で剥がれました':
      report?.damage.braced?'根元はまだつながっています　／　浮いた縁に触れてみてください':
      report?.damage.bond&&report.damage.scored?'ひびが入りました　／　筋の端か中央をもう一度タップ':
      report?.damage.split?'大きく二つに割れました　／　逆向きにも弾けます':
      report?.damage.scored&&report.damage.raised>1?'近くにひびが二つあれば、間を「軽く」でタップ':
      report?.damage.response==='lift'?'縁が浮きました　／　同じ面を押すと剥がれます':
      report?.damage.scored?'「強く」に切り替えて、ひびの端か中央をタップ':
      hit?.fromTurn?'回した勢いで、浮いていた飴が剥がれました':
      report?.damage.joined?'隣のひびまでつながって剥がれました':
      report?.damage.peeled?'一枚、剥がれました　／　別の場所にもひびを入れられます':
      !$('tablePair').hidden?'「卓上を拡大」で、止まっていた破片を追えます':
      history.remaining<.001?'飴が剥がれました。串を回して眺められます':
      hits?hits+' 回目　・　'+(report.damage.joined?'隣の割れ目までつながりました':
        report.damage.foot?report.free?'底の縁が欠けました':'厚い縁です。もう一度触れてみてください':
        report.damage.neck>.22?'両側の割れ目がつながり、縁が緩みました':
        report.damage.meridian&&report.damage.raised?'縦の亀裂をもう一度押すと、曲面が外れます':
        report.damage.raised?'浮いた縁を弾くか、串を素早く回してみてください':
        hit.flick>.25&&report.free?'弾く向きや速さを変えてみてください':
        report.free?'続けてタップ　／　ゆっくりなぞると剥がせます':
        report.damage.seams?'ひびが入りました。もう一度触れてください':'もう一度触れてください'):prompts[level];
  }
  function discard(g){
    if(!g?.coat)return;
    for(const mesh of g.coat.children)disposePiece(mesh);
    coating.remove(g.coat);g.coat=null;g.path=null;g.held=[];g.edge=g.fixed=g.flash=null;
  }
  function pairOff(){
    grains=null;$('grains').setAttribute('aria-pressed','false');$('grains').textContent='粉を拡大';
    pair=null;$('pair').setAttribute('aria-pressed','false');$('pair').textContent='空中を追う';
    $('tablePair').setAttribute('aria-pressed','false');$('tablePair').textContent='卓上を拡大';
  }
  function inspectGrains(focus,replay=true){
    pairOff();followPiece(false);detail(false);grains=focus;
    $('grains').setAttribute('aria-pressed','true');$('grains').textContent='全体に戻る';
    if(replay)seek(lead+Math.max(0,grains.at-tracks.epoch/hz-.058));
    hint();
  }
  $('grains').onclick=()=>{
    if(grains){pairOff();hint();return;}
    if(tracks?.grainFocus)inspectGrains(tracks.grainFocus);
  };
  function seePair(event,replay=true){
    pairOff();followPiece(false);detail(false);pair={...event,ground:'resting' in event.pair[0]};
    const lens=$(pair.ground?'tablePair':'pair');
    lens.setAttribute('aria-pressed','true');lens.textContent='全体に戻る';
    // Open just before a verified contact. Holding anywhere continues
    // through the collision using the same C gesture as a normal tap.
    if(replay)seek(lead+(Math.max(runStart,event.tick-(pair.ground?21:41))-tracks.epoch)/hz);
    hint();
  }
  $('pair').onclick=()=>{
    if(pair&&!pair.ground){pairOff();hint();return;}
    const event=seq.best(runStart);
    if(event)seePair(event);
  };
  $('tablePair').onclick=()=>{
    if(pair?.ground){pairOff();hint();return;}
    const event=seq.tabletop(runStart);
    if(event)seePair(event);
  };
  // A slow camera approach before the first touch, independent of the
  // model and simulation. Do not animate a stationary touch target.
  const motionOK=isGallery&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const exhibit=motionOK&&set.framing!=='study'?exhibitLens():null;
  const entry=entranceFloor();
  let nearby=0;
  const guideToGlass=returnGuide();
  let entered;
  function framing(){
    if(scripted)return .77;
    const base=clamp(.78*(canvas.clientHeight-142)/Math.min(canvas.clientWidth,canvas.clientHeight),.54,.89);
    if(!motionOK||entered==null||fixed||!Number.isFinite(ctx.clock))return base;
    const age=ctx.clock-entered;
    return base*(.936+.064*smoothstep(age,0,2.8));
  }
  const resetCamera=()=>{camera.position.set(0,0,18);camera.zoom=framing()*zoom;setLens(camera);};
  function idle(){
    if(entry.pose)return entry.pose;
    const base={p:new V(0,-.15,0),q:new Q().setFromEuler(new T.Euler(.34,-.25,0,'XYZ'))};
    if(phase==='idle'&&!fixed&&gravity===0)exhibit?.opening(base,ctx.clock-entered,tour?.scene);
    return base;
  }
  function atBase(base){
    stageLight?.reset();
    throwView=null;
    rig.quaternion.copy(base.q);rig.position.copy(base.p);
    fruit.position.setScalar(0);fruit.quaternion.copy(yaw(initialYaw));
    wood.set(seq.world.stick.at(0));
    floorCorrection=0;
    const stage=gravity===0||entry.pose?entry.show(seq.stageAt(0),ctx.clock):undefined;
    exposure?.followFloor(stage?.open??0,ctx.clock);
    pool([],-1,1,camera,0,stage);
    prism.update([]);sugar.soft.mesh.visible=false;
    shell.visible=true;coating.visible=loose.visible=false;
    offset.value.copy(base.p);resetCamera();
  }
  function find(x,y,tolerance=0){
    bare=false;
    const rect=canvas.getBoundingClientRect();
    const pointer=new T.Vector2((x-rect.left)*2/rect.width-1,1-(y-rect.top)*2/rect.height);
    camera.updateMatrixWorld();fruit.updateWorldMatrix(true,true);
    cast(sphere,pointer,camera);
    const attached=panels();
    if(attached){
      const back=skin(sphere);
      let target=onFilm(sphere,fruit,attached,back?.distance);
      if(!target&&tolerance&&history.finish?.left<=8){
        target=visibleSpot(attached,fruit,camera,canvas,skin,handle(),{x,y,radius:tolerance});
      }
      if(!target&&back){bare=true;hint();}
      return target;
    }
    const h=pick(sphere);
    if(!h)return;
    const row=(1-h.uv.y)*192;
    if(row<7||row>177)return;
    if(row>147){
      const col=h.uv.x*256,limit=current?.cut?.[Math.floor(col)%256];
      if(limit<=154){bare=true;hint();return null;}
      const p=fruit.worldToLocal(h.point.clone());
      const n=new V(p.x+.037,.13,p.z-.009).normalize();
      return {p,n,col,row,foot:true};
    }
    const picked=pickSugar(sphere,current,h,fruit.worldToLocal(h.point.clone()));
    if(!picked){bare=true;hint();return null;}
    const {a,b,c}=h.face,w=h.barycoord;
    const film=outer.attributes.filmMM;
    const skinMM=w?w.x*film.getX(a)+w.y*film.getX(b)+w.z*film.getX(c):undefined;
    return {...picked,skinMM,n:h.normal.clone().normalize(),col:h.uv.x*256,row};
  }
  function trimFuture(){
    flush();
    bare=false;
    const cursor=eventTick();
    while(grips.length&&grips.at(-1).from>cursor)grips.pop();
    if(grips.at(-1)?.until>cursor)grips.at(-1).until=cursor;
    // Cutting during a rewind branches from the fruit on screen. Remove
    // only future events, then rebuild the material chart in the same order.
    if(tracks&&shownTick<tracks.epoch-1e-6){
      while(groups.length&&groups.at(-1).epoch>shownTick+1e-6){
        const g=groups.pop();
        discard(g);
        for(const item of g.flying){
          loose.remove(item.mesh);disposePiece(item.mesh);all.pop();
        }
      }
      history.reset();
      drawn.length=groups.at(-1)?.drawEnd??0;
      flights.trim(drawn.length);
      sugar.rewind(groups.at(-1)?.report.texels??0);
      for(const g of groups)history.advance(g.hit,g.force,set.adhesion??1);
      hits=groups.length;tracks=groups.at(-1);
      if(!hits){
        hit=null;current=null;runStart=0;
        t=lead+shownTick/hz;
        if(!seq.lifted){phase='idle';t=shownTick=0;$('transport').hidden=true;}
      }
      if(hits){
        runStart=Math.min(runStart,tracks.epoch);
        hit=tracks.hit;
        t=lead+(shownTick-tracks.epoch)/hz;
      }
    }
  }
  function strike(target,base,force,swipe,holding=false){
    reviewEnd=-1;review.hidden=true;
    clearGuide();
    trimFuture();
    const begin=performance.now();
    const costs={};
    let stamp=begin;
    function mark(name){const now=performance.now();costs[name]=+(now-stamp).toFixed(2);stamp=now;}
    // Saved examples encode strokes in the original fruit frame. A
    // pointer, in contrast, aims at the current rotated world pose.
    const view=base.q.clone();
    if(!target.recorded)view.multiply(fruit.quaternion);
    const inv=view.invert(),n=target.n;
    // The stroke sets the tangential component of the incoming impulse.
    const shear=swipe.clone().applyQuaternion(inv).projectOnPlane(n);
    if(shear.lengthSq()<.0001)shear.set(0,1,0).projectOnPlane(n);
    shear.normalize();
    const dir=n.clone().addScaledVector(shear,-.46-.39*(target.flick??0)).normalize();
    const tangent=new V(n.z,0,-n.x).normalize();
    const heading=Math.atan2(shear.dot(n.clone().cross(tangent)),shear.dot(tangent));
    // Only the three prerecorded impact studies use a crushing blow.
    // Store time in the same coordinates as the rigid body replay.
    hit={press:!target.recorded,g:gravity,at:Math.max(0,shownTick/hz),...target,dir,shear,heading,force,initialYaw,
      v:new V(),w:new V(0,!hits?wheel.speed:0,0)};
    // The screen ray defines the push. The original shear still scores
    // the coating, including the default direction of an ordinary tap.
    if(gravity<1&&!target.recorded)hit.towardEye=new V(0,0,1).applyQuaternion(inv);
    if(orbiting&&(target.drag||target.flick>.08||target.vertical))
      hit.strokeWorld=swipe.clone().applyQuaternion(base.q.clone().invert());
    if(history.finish||hit.lip==null&&(drawn.length>2180||tracks?.report.fractureLoad>1700000))hit.strip=true;
    const net=history.advance(hit,force,set.adhesion??1);
    if(!net){hit=tracks?.hit;hint();return;}
    finished=false;
    mark('crack');
    // Work in the existing world. A delayed lip from an earlier hit
    // remains in that hit's group until its own release tick.
    const epoch=hits||seq.lifted?Math.max(tracks?.epoch??0,eventTick()):0;
    if(!hits||epoch-tracks.epoch>hz*.40)runStart=epoch;
    runStart=Math.max(runStart,epoch-Math.round(lead*hz));
    // Keep one earlier state as the left endpoint of the scrubber.
    const prior=groups.findLast(g=>g.epoch<epoch-hz*lead);
    if(prior)for(const g of groups)if(g.id<prior.id)discard(g);
    hits++;pose=base;
    // The first moving lips stay with the cut shell until it opens.
    const mesh=faces.build(net),flash=impact.build(net);
    let parts;
    function prepare(){
      if(parts)return;
      stamp=performance.now();
      if(net.strip){parts=net.parts;mark('mesh');return;}
      parts=pieces(net,force,set.adhesion??1,tracks?.held);
      mark('mesh');
      facetCuts(parts,hit,seed);
      if(net.skirtState)trimSkirt(parts[0].geometry,net.skirtState.cut);
      parts.push(...net.rim);
      mark('edges');
    }
    function finish(){
      prepare();
      stamp=performance.now();
      for(const part of parts){
        const g=part.geometry;
        if(part.joint){
          const separation=part.attached?1e6:(epoch+Math.round(part.start*hz))/hz;
          const lift=liftAttributes(g,g.attributes.position.count,separation);
          const {pivot,axis,angle}=part.joint;
          const vertex=new V();
          for(let i=0;i<lift.count;i++){
            vertex.fromBufferAttribute(g.attributes.position,i).sub(pivot);
            const lever=vertex.addScaledVector(axis,-vertex.dot(axis)).length();
            const gap=clamp(lever*Math.sin(angle)/.053,0,1);
            lift.setXYZW(i,part.from*gap,part.to*gap,part.liftAt+epoch/hz,(part.recoil??0)*gap);
          }
        }
      }
      tracks=seq.add(hit,force,parts,epoch);
      mark('solver');
      const group=tracks;
      group.priorTint=groups.at(-2)?.report?.damage.tint??1;
      if(!net.strip&&!scripted&&!set.capture)prefetch(group);
      group.panels=net.held;
      group.report={damage:net.stats,free:group.chips.length,crossings:net.crossings,
        gravitySI:hit.g*9.80665,massError:seq.world.massError()};
      group.coat=new T.Group();
      group.path=paint.shadowPath(net,parts[0]);
      group.held=[];
      coating.add(group.coat);
      group.coat.add(mesh);
      if(flash){group.flash=flash;group.coat.add(flash);}
      const edgeLight=slit.build(net);
      if(edgeLight)group.coat.add(edgeLight);
      if(net.skirtState){
        group.cut=net.skirtState.cut;
        group.coat.add(new T.Mesh(net.skirtState.cap(),paint.thick));
      }
      if(net.strip){
        const rest=crumbs(net.held.map(p=>({mesh:p})),paint.held);
        if(rest)group.coat.add(rest);
      }else group.edge=exposedEdge(net,parts[0]);
      const items=parts.map(part=>{
        const mesh=new T.Mesh(part.geometry,part.residue?paint.rest:part.joint?sugar.raised:part.id<0?paint.held:paint.candy);
        if(part.id<0)group.fixed=mesh;
        const chip=part.residue?null:group.chips.find(c=>c.id===part.id);
        if(part.joint)mesh.renderOrder=2;
        const item={mesh,chip,part,hinge:part.joint?hinge(part):null,epoch,birth:chip?.frame/hz};
        if(chip){
          loose.add(mesh);group.flying.push(item);all.push(item);
        }else if(!part.residue){
          group.coat.add(mesh);if(part.joint)group.held.push(item);
        }
        return item;
      });
      const residue=crumbs(items.filter(i=>i.part.residue),paint.rest);
      if(residue)group.coat.add(residue);
      mark('assembly');
      const offset=drawn.length,free=[];
      group.grains=[];
      for(const item of group.flying){
        const grains=set.powder===false?null:subdivide(net,item,seed);
        if(grains){
          item.split=true;group.grains.push(...grains);free.push(...grains);
        }else free.push(item);
      }
      drawn.push(...free);group.drawEnd=drawn.length;
      group.report.powder=free.filter(i=>i.parent||i.part.kind==='dust').length;
      group.report.reused=group.held.filter(i=>i.part.reused).length;
      group.report.retained=group.flying.filter(i=>i.retained).length;
      mark('powder');
      // Preserve the original peel threshold when the GPU tree layout changes.
      group.report.fractureLoad=groups.at(-2)?.report.fractureLoad??0;
      group.report.texels=sugar.build(free.concat(group.held),hits>1,true,ctx.renderer,group.report);
      flights.append(free,offset);
      mark('optics');
      profile={...costs,total:+Object.values(costs).reduce((a,b)=>a+b,0).toFixed(2)};
      group.leaders=group.flying.filter(i=>!i.split&&!i.chip.fine&&i.part.radius>.064)
        .sort((a,b)=>b.part.area-a.part.area).slice(0,2);
      largest=group.flying.reduce((best,i)=>!best||i.part.area>best.part.area?i:best,null);
      $('chase').hidden=!largest;
      $('duet').hidden=true;
      if(!largest)followPiece(false);
      pairOff();$('grains').hidden=$('pair').hidden=$('tablePair').hidden=true;
    }
    const earliest=(t,s)=>s&&!s.attached?Math.min(t,Math.round(s.start*hz)):t;
    const firstRelease=net.rim.reduce(earliest,net.states.reduce(earliest,Infinity));
    const plate=net.states.reduce((t,s)=>s?.kind==='plate'?earliest(t,s):t,Infinity);
    hit.cue={response:net.stats.response,profile:!!net.stats.meridian,first:Number.isFinite(firstRelease)?firstRelease/hz:null,
      plate:Number.isFinite(plate)?plate/hz:null};
    opening={prepare,finish,mesh,flash,panels:net.held,shown:false,firstRelease,report:{damage:net.stats,free:net.stats.plates}};
    $('duet').hidden=$('tableDemo').hidden=$('grainDemo').hidden=true;
    if(scripted||examplePending)flush();
    if(!macro||hits===1)focus.copy(target.p);
    $('macro').hidden=false;detail(macro);
    phase='play';paused=false;carry=0;t=scripted?0:lead;durationTo(gravity<1?lead+flightSeconds:end);
    shownTick=epoch;
    sound?.strike(epoch,hits,hit,net.stats);
    startHitTime(hit,holding);
    $('time').value=t;
    $('transport').hidden=false;caption($('play'),'停止');
    hint();
    clock=null;
    if(opening)profile={...costs};
  }
  // Stepped captures must not depend on scheduling of background work.
  const scriptCapture=()=>set.capture===true;
  function animate(time){
    if(opening&&!scripted&&time>=lead&&time<lead+.045&&
       (!opening.shown||opening.presenting&&!paused&&!scriptCapture())){
      if(!opening.shown&&!scriptCapture()){
        const first=opening;
        // Present the real seam first. Prepare geometry while the GPU
        // finishes the draw and yield before the next physics advance.
        // A cut with precomputed faces can leave the seam pass on the
        // very next frame. Keep the early paint fence for fresh cracks.
        first.presenting=!first.report.damage.strip;
        if(first.presenting)queueMicrotask(async()=>{
          await ctx.renderer.backend.device?.queue.onSubmittedWorkDone();
          first.presenting=false;
        });
        setTimeout(()=>{if(opening===first)first.prepare();},0);
      }
      opening.shown=true;
      if(!opening.mesh.parent)fruit.add(opening.mesh);
      // The previous shell is still on screen during the first paint.
      // Its pulse must not restart when the new cut's clock resets.
      if(current?.flash)current.flash.visible=false;
      if(opening.flash&&!opening.flash.parent)fruit.add(opening.flash);
      faces.age.value=time-lead;
      visualFrame=hits;
      return;
    }
    const preparing=!!opening;
    const start=performance.now();
    flush();
    const raw=seq.time(time-lead);
    const tick=Math.abs(raw-Math.round(raw))<1e-7?Math.round(raw):raw,seconds=tick/hz;
    shownTick=tick;
    const stamp=performance.now();
    seq.advance(tick);
    // Read the selection at the same solver boundary where switchField wrote it.
    // Keep the floor and rigid bodies at the actual fractional playback time.
    const fieldTick=eventTick();
    const fieldNow=seq.gravityAt(fieldTick);
    const stage=entry.show(seq.stageAt(tick),ctx.clock);
    exposure?.followFloor(stage.open,ctx.clock);
    const attraction=seq.orbitAt(fieldTick);
    if(fieldNow!==gravity||attraction!==orbiting){indicate(fieldNow,attraction);hint();}
    if(preparing)profile.advance=+(performance.now()-stamp).toFixed(2);
    const visible=groups.findLast(g=>g.epoch<=tick+1e-7&&g.coat);
    const after=!!visible,age=after?(tick-visible.epoch)/hz:0;
    if(current!==visible){
      presses?.invalidate(); // A saved pose must use the same attached panels.
      if(current?.coat)current.coat.visible=false;
      if(visible){
        const start=performance.now();paint.contact(visible.path);
        profile.shadow=+(performance.now()-start).toFixed(1);
      }
      current=visible;
    }
    for(const g of groups)if(g.coat)g.coat.visible=g===visible;
    rig.position.copy(pose.p);rig.quaternion.copy(pose.q);
    exhibit?.join(rig,seconds);
    if(after||seq.lifted)sample(seq.world.root,seconds,fruit);
    else{fruit.quaternion.copy(yaw(initialYaw));fruit.position.setScalar(0);}
    // The first physics sample already includes the last seat offset.
    // Interpolate the old endpoint with that same visible pose.
    if(stage.seat)fruit.position.y+=stage.seat;
    wood.set(seq.world.stick.at(tick),stage.solid?stage.level:-Infinity);
    if(woodPhase()!==woodCue)hint();
    shell.visible=!after;coating.visible=loose.visible=after;
    faces.age.value=age;sugar.age.value=seconds;
    if(visible?.flash)visible.flash.visible=age>=0&&age<visible.flash.geometry.userData.until;
    if(visible)for(const {mesh,hinge} of visible.held)hinge(mesh,age);
    for(const item of all){
      const {mesh,chip,hinge,epoch}=item;
      mesh.visible=after&&tick>=epoch-1e-7;
      item.released=mesh.visible&&tick>=chip.frame;
      if(!mesh.visible)continue;
      const dt=(tick-chip.frame)/hz;
      mesh.material=dt>=0?sugar.layers[0]:hinge?sugar.raised:paint.candy;
      mesh.renderOrder=dt>=0?4:hinge?2:0;
      if(dt<0){
        if(hinge){
          hinge(mesh,(tick-epoch)/hz);
          mesh.position.applyQuaternion(fruit.quaternion).add(fruit.position);
          mesh.quaternion.premultiply(fruit.quaternion);
        }else{mesh.position.copy(fruit.position);mesh.quaternion.copy(fruit.quaternion);}
      }else{
        if(chip.fine){
          const g=chip.motion;
          g.mesh=mesh;g.parent=item;
          placeGrain(g,seconds,floor,seq.field,stage);
          const drop=g.flight.drops?.findLast(d=>dt>=d.at);
          const land=drop?drop.at+drop.drop.land:g.flight.land;
          chip.landing=stage.solid&&Number.isFinite(land)?chip.frame+Math.ceil(land*hz):undefined;
        }else sample(chip.track,dt,mesh,chip.center);
        if(item.split)mesh.visible=false;
      }
    }
    for(const item of drawn)if(item.parent){
      item.mesh.visible=item.released=item.parent.released;
      if(!item.released)continue;
      item.mesh.renderOrder=4;
      placeGrain(item,seconds,floor,seq.field,stage);
    }
    floorCorrection=stage.solid?seat(all,stage.level):0;
    // Until the visible marble meets its collider, clear both the free
    // glass and the attached rim, fruit and skewer in table coordinates.
    if(stage.open<1&&(!stage.solid||stage.y>stage.level)){
      stage.y=belowReleased(drawn,stage.y);
      stage.y-=seat(all,stage.y,false);
    }
    if(tracks&&!tracks.grainFocus&&tracks.grains.length&&tick>=tracks.epoch+13&&gravity>0){
      tracks.grainFocus=grainFocus(tracks,floor,seq.field);
      $('grains').hidden=!tracks.grainFocus;
    }
    if(!pair){
      $('pair').hidden=!seq.best(runStart);
      const available=stage.solid&&!!seq.tabletop(runStart);
      if($('tablePair').hidden===available){
        $('tablePair').hidden=!available;hint();
      }
    }
    const out=Math.max(0,(tick-runStart)/hz);
    const loc=fruit.position.clone().applyQuaternion(pose.q).add(pose.p);
    offset.value.copy(loc);
    const freeView=seq.lifted||seq.field.changes.length>0;
    const chase=fixed?0:freeView?1:smoothstep(out,0,.14);
    const tracked=loc.clone().sub(pose.p).multiplyScalar(chase);
    const baseZoom=framing()*zoom;
    camera.position.set(tracked.x,tracked.y,18+tracked.z);
    // Keep a fixed view relative to the new tabletop after each return.
    // It never follows the fruit or reacts to a free shard.
    if(fixed&&stage.home!==floor)camera.position.add(new V(0,stage.home-floor,0).applyQuaternion(pose.q));
    camera.zoom=baseZoom*(1-(fixed||freeView?0:.04*smoothstep(out,.04,.32)));
    const flightWeight=freeView?freeWeight(seq.field.changes,tick,hz):0;
    let lens=0;
    stageLight?.measure(seq,tick,hz,rig,fruit,loc,flightWeight);
    if(ui)nearby=inReach(seq,tick,hz,gravity);
    throwView=null;
    if(!fixed&&freeView){
      lens=floatingView(camera,seq,pose,fruit,tick,hz,baseZoom,flightWeight);
      // Let the view gently open with the light at take-off. Avoid
      // changing the projection under a fingertip or while carrying.
      // The next collision level can change instantly mid-flick. Follow
      // the continuous room height until the new table has caught up.
      const reframe=set.framing!=='study'&&returning(seq.field,tick,hz);
      const level=reframe?stage.home:stage.level;
      if(!stage.solid||reframe)lens*=.68+.32*Math.max(stage.light,smoothstep(fruit.position.y-level+floor,.08,.45));
      if(!macro&&!tracking&&!pair&&!grains&&!set.close)
        throwView=followThrow(camera,seq,pose,fruit,tick,hz,baseZoom,flightWeight,depthPerUnit*lens);
      lens*=throwView?.lensScale??1;
      if(!macro&&!tracking&&!pair&&!grains&&!set.close)
        lens=frameOrbits(camera,seq,pose,loc,tick,hz,lens,zoom,baseZoom,flightWeight,set.framing==='study');
      if(stageLight&&!macro&&!tracking&&!pair&&!grains&&!set.close&&orbiting)
        lens=stageLight.compose(camera,lens,throwView);
      if(exhibit&&!macro&&!tracking&&!pair&&!grains&&!set.close)
        lens=revealRing(camera,lens,seq,tick,hz,loc,zoom,throwView,nearby);
    }
    if(macro){
      const point=focus.clone().applyQuaternion(fruit.quaternion).add(fruit.position).applyQuaternion(pose.q).add(pose.p);
      camera.position.set(point.x,point.y,18);
      camera.zoom=2.15*zoom;
    }
    // Optional inspection camera. Keep the world, normals and ray
    // directions identical to the wide shot while following a flake.
    if((tracking||set.close)&&largest){
      const {mesh,chip}=largest;
      const point=chip.center.clone();
      if(after&&(mesh.visible||largest.released))point.applyQuaternion(mesh.quaternion).add(mesh.position);
      point.applyQuaternion(pose.q).add(pose.p);
      camera.position.set(point.x,point.y,18);
      camera.zoom=set.close?+set.close:2.9*zoom;
    }
    if(grains){
      rig.quaternion.setFromEuler(new T.Euler(.84,-.25,0,'XYZ'));
      const target=grains.point.clone().applyQuaternion(rig.quaternion).add(pose.p);
      camera.position.set(target.x+(grains.demo?.39:0),target.y+(grains.demo?-.244:.061),18);
      camera.zoom=(set.grainZoom??(grains.demo?3.32:3.95))*zoom;
    }else if(pair?.ground){
      // Keep the table and adjacent stationary crumbs fixed on screen.
      // Only this inspection lens looks down at a steeper angle.
      rig.quaternion.setFromEuler(new T.Euler(.77,-.25,0,'XYZ'));
      const target=new V(...pair.point).applyQuaternion(rig.quaternion).add(pose.p);
      const size=Math.max(...pair.pair.map(p=>p.mm));
      camera.position.set(target.x,target.y,18);
      camera.zoom=clamp(42/size,2.1,5.8)*zoom;
    }else if(pair){
      const point=new V(...pair.point);
      const a=pair.pair.map(p=>all.find(o=>o.chip.batch.id===p.hit&&o.chip.id===p.id));
      // A fixed neighbourhood of the solver contact, with a short smooth
      // pan from the two centres. Do not rotate or bend the trajectories.
      const c=new V();
      for(const o of a){
        const p=o.chip.center.clone();
        if(o.mesh.visible||o.released)p.applyQuaternion(o.mesh.quaternion).add(o.mesh.position);
        c.addScaledVector(p,.5);
      }
      point.lerp(c,.81).applyQuaternion(pose.q).add(pose.p);
      camera.position.set(point.x,point.y,18);
      camera.zoom=2.52*zoom;
    }
    if(!macro&&!tracking&&!set.close&&!grains&&!pair){
      if(wood.free&&watchWood){
        camera.position.copy(stick.position).applyQuaternion(pose.q);camera.position.z+=18;
      }else if(!fixed&&wood.free){
        wood.frame(camera,pose,loc,baseZoom,depthPerUnit*lens,(tick-wood.state.freed)/hz);
      }else if(!fixed&&!wood.free&&tipStudy){
        const dir=new V(0,1,0).applyQuaternion(stick.quaternion).applyQuaternion(fruit.quaternion).applyQuaternion(pose.q);
        const lean=smoothstep(-dir.y,.08,.72);
        camera.position.y-=lean*.54;camera.position.x+=dir.x*.21;
        camera.zoom*=.93;
      }else if(!wood.free&&prying&&canvas.clientHeight<canvas.clientWidth*1.45){
        camera.position.y+=.12;camera.zoom*=.865;
      }
      if(!fixed&&!wood.free&&!prying&&!tipStudy&&freeView)frameTipReturn(camera,seq,pose,fruit,tick,hz,canvas.clientHeight);
      if(exhibit&&!fixed&&!watchWood&&!prying&&!tipStudy)ui?.frame(camera,ctx.clock);
      // Apply the pickup lock after fitting both subjects. Reapply it
      // while scrubbing so the camera cannot slide under a held stick.
      const frame=gesture?.lock??grips.findLast(f=>f.from<=tick&&tick<f.until+f.recover*hz);
      let lock=0;
      if(frame&&(frame.wood||!fixed&&freeView)){
        let alpha=gesture?.lock?1:1-smoothstep((tick-frame.until)/hz,0,frame.recover);
        if(frame.tow&&!gesture?.lock){
          const off=seq.field.orbits.find(e=>!e.active&&e.tick>=frame.until&&e.tick<=tick);
          if(off)alpha*=1-smoothstep((tick-off.tick)/hz,0,.38);
        }
        camera.position.lerp(frame.eye,alpha);
        let view=baseZoom*frame.zoom;
        if(frame.tow){
          // Keep the initial grip steady. Open up only near the edge,
          // leaving the space behind the apple visible until release.
          const p=frame.until==null||tick<=frame.until?fruit.position:seq.world.root[frame.until]?.p;
          if(p){
            const {origin,anchor,unit}=frame.tow;
            const wide=towWidth(p.distanceTo(origin)/unit);
            camera.position.addScaledVector(anchor,(1-wide)*alpha);
            view/=wide;
          }
        }
        camera.zoom=T.MathUtils.lerp(camera.zoom,view,alpha);
        lens=T.MathUtils.lerp(lens,frame.lens,alpha);
        lock=alpha;
      }
      if(!fixed&&!wood.free&&!prying&&freeView)
        frameSkewer(lens,lock,seq.world.root,tick);
    }
    setLens(camera,(macro||tracking||set.close||grains||pair)?0:lens);
    const lit=performance.now();
    const tint=visible?.report.damage.tint;
    const before=visible?.priorTint??1;
    pool(drawn,seconds,tint==null?1:T.MathUtils.lerp(before,tint,smoothstep(age,.008,.134)),camera,flightWeight,
      entry.pose||seq.field.stages[0]?.tick<=tick?stage:undefined);
    prism.update(drawn,set.omitBeam);
    if(preparing)profile.light=+(performance.now()-lit).toFixed(2);
    sugar.stack(drawn,rig,camera);
    flights.update();
    sugar.poses.update(ctx.renderer,drawn.length);
    sugar.resize(camera,rig,stage.y-12*stage.open,loc,fruit);
    archive?.update(seq,drawn);
    $('time').value=time;
    if(visible?.panels){
      const done=!visible.panels.length&&seq.world.pending===0&&visible.chips.every(c=>c.frame<=shownTick);
      if(done!==finished){finished=done;presses?.invalidate();hint();}
    }
    review.hidden=reviewing()||!recentContact();
    updateGuide();
    visualFrame=hits;
    if(preparing){
      profile.update=+(performance.now()-start).toFixed(1);
      queueMicrotask(()=>{profile.submit=+(performance.now()-start).toFixed(1);});
    }
  }
  function exampleHit([col,row],held=false){
    const i=row*257+col,p=new V().fromBufferAttribute(outer.attributes.position,i);
    const n=new V().fromBufferAttribute(outer.attributes.normal,i);
    strike({p,n,col,row,recorded:true},idle(),powers[2],new V(col>74?-.82:.82,-.51,0),held);
  }
  // Replay just the input to the first flick of the light study.
  // Start at release; use the normal 0 G solver, C clock and coating.
  // The picked vertex is on the existing mesh at any film thickness.
  function freeTake(stroke){
    if(phase!=='idle'||hits||primed)return;
    wheel.stop();initialYaw=0;
    switchField(0,false,true);pose=idle();
    sunTake.lift(seq,wood.x);
    animate(lead+sunTake.contact/hz);
    const {target,force,swipe}=sunTake.input(outer,...stroke);
    strike(target,pose,force,swipe);
    flush();
    runStart=sunTake.release;again();return true;
  }
  // Pause on a real separation so even a first-time visitor can choose
  // where to touch. No velocity or collision is pre-recorded.
  $('fingerDemo').onclick=()=>{
    if(freeTake([])){practice=true;seek(readyToFlick);animate(t);hint();}
  };
  $('relayDemo').hidden=mm!==1||seed!==26;
  $('relayDemo').onclick=()=>{
    if($('relayDemo').hidden||!freeTake([]))return;
    practice=exampleBrush(seq,rig,Math.round(seq.time(readyToFlick-lead)));
    hint();
  };
  $('retryFinger').onclick=()=>{
    if(practice&&hits===1&&!gesture){seek(readyToFlick);animate(t);hint();}
  };
  $('sunDemo').onclick=()=>freeTake(Array.isArray(set.sunStroke)?set.sunStroke:[]);
  $('floatDemo').onclick=()=>freeTake([65,60,45,-87]);
  function duet(plan){
    if(hits)return;
    switchField(1);
    exampleHit(plan.first);
    examplePending=plan;
  }
  $('duet').onclick=()=>duet(example);
  $('tableDemo').onclick=()=>duet(tabletopExample);
  function preset(col=set.col??49,row=set.row??85,strength=level,press=!set.grains){
    const base=idle(),i=row*257+col;
    const p=new V().fromBufferAttribute(outer.attributes.position,i);
    const n=new V().fromBufferAttribute(outer.attributes.normal,i);
    strike({p,n,col,row,press},base,powers[strength],new V(.82,-.51,0));
  }
  function grainDemo(replay){
    switchField(1);
    // A sampled hit where the same fan contains both fines and a rolling
    // triangular flake. Change only the camera, never the launch impulse.
    preset(75,100,2,false);flush();
    seq.advance(40);
    const focus=grainFocus(tracks,floor);
    if(!focus)return;
    tracks.grainFocus={...focus,demo:true};
    $('grains').hidden=false;
    inspectGrains(tracks.grainFocus,replay);
  }
  $('grainDemo').onclick=()=>{if(!hits)grainDemo(true);};
  // A paused scene still records its last render time. Resume a grip
  // from there, without integrating all the time spent at rest.
  function setPause(v,from=null){carry=0;paused=v;clock=from;caption($('play'),v?'再生':'停止');}
  const oldest=()=>archive?.floor?Math.max(0,lead+(archive.floor-(tracks?.epoch??0))/hz):0;
  function seek(u){exposure?.clearPreview();presses?.invalidate();reviewEnd=-1;clearGuide();wheel.stop();tempo.start();setPause(true);t=clamp(u,oldest(),until);hint();}
  function again(held=false){
    exposure?.clearPreview();
    reviewEnd=-1;
    wheel.stop();
    flush();
    if(phase!=='play')return;
    if(archive?.floor>runStart){
      tempo.start(held);t=Math.max(oldest(),until-3.5);setPause(false);hint();return;
    }
    if(!tracks){t=tipStudy?lead+586/hz:lead;setPause(false);return;}
    const begin=grains?Math.max(tracks.epoch,grains.at*hz-21):pair?.ground?Math.max(runStart,pair.tick-21):runStart;
    const delay=(tracks.epoch-begin)/hz;
    if(pair||grains)tempo.start(held);
    else startHitTime(tracks.hit,held,delay,true);
    t=lead-delay;setPause(false);hint();
  }
  function reset(){
    presses?.clear();
    pickChip.clear();
    sugar.clearStack();
    sound?.reset();
    exhibit?.reset();
    exposure?.clearPreview();
    entry.reset();
    tour?.stop();archive?.reset();entered=enterBelt?undefined:ctx.clock;
    orbitDemo=false;
    if(tipStudy&&slow)$('slow').click();
    prying=watchWood=tipStudy=false;
    practice=false;reviewEnd=-1;review.hidden=$('retryFinger').hidden=true;
    clearGuide();finished=false;$('look').hidden=true;
    wheel.stop();initialYaw=0;durationTo(end);
    canvas.style.cursor='';
    if(opening){
      fruit.remove(opening.mesh);disposePiece(opening.mesh);
      if(opening.flash){fruit.remove(opening.flash);disposePiece(opening.flash);}
      opening=null;
    }
    for(const i of all)if(i.chip)disposePiece(i.mesh);
    for(const g of groups)discard(g);
    flights.dispose();
    drawn.length=0;loose.clear();seq.reset();hits=shownTick=runStart=visualFrame=0;
    document.body.classList.remove('carrying');
    grips.length=0;
    const startFree=!scripted&&(set.start??(floorStudy?'earth':'float'))!=='earth';
    if(startFree)seq.gravity(0,0,Infinity,0,true);
    indicate(startFree?0:1);
    if(!explicitCamera)follow(startFree);
    current=null;examplePending=false;bare=false;pairOff();
    $('pair').hidden=$('tablePair').hidden=true;$('duet').hidden=$('tableDemo').hidden=$('grainDemo').hidden=false;
    history.reset();tracks=hit=null;
    paint.contact(new Path2D());atBase(idle());
    $('peel').hidden=true;
    $('chase').hidden=true;followPiece(false);largest=null;
    $('macro').hidden=true;detail(!!set.macro);
    clearTimeout(gesture?.timer);
    phase='idle';paused=false;gesture=null;zoom=1;clock=null;
    $('orbitDemo').hidden=false;
    tempo.start();$('tempo').hidden=true;
    $('grains').hidden=true;$('transport').hidden=true;$('forces').hidden=false;
    $('hint').textContent=primed?'光と飴を準備しています':prompts[level];t=0;
    woodControls();
  }
  function follow(v){
    fixed=!v;
    $('follow').setAttribute('aria-pressed',String(v));$('fixed').setAttribute('aria-pressed',String(!v));
  }
  $('fixed').onclick=()=>{explicitCamera=true;follow(false);};
  $('follow').onclick=()=>{explicitCamera=true;follow(true);};follow(!fixed);
  function peelNext(){
    if(!hits||gesture)return;
    flush();
    const rot=rig.quaternion.clone().multiply(fruit.quaternion).invert();
    const n=new V(0,0,1).applyQuaternion(rot);
    const p=n.clone().multiplyScalar(.95);
    const edge=history.finish?.nearest(p).best;
    if(edge){p.copy(edge.center);n.copy(edge.normal);}
    wheel.stop();
    strike({p,n,strip:true,assist:true},pose??idle(),powers[level],new V(.84,.52,0));
  }
  $('peel').onclick=()=>{orbitDemo=false;peelNext();};
  // Replay real peeling commands, never a second shell or a fixed orbit.
  // The user can take over at any point, including during the first strike.
  $('orbitDemo').onclick=()=>{
    if(phase!=='idle'||gesture||primed)return;
    switchField(0,true,true);follow(true);
    orbitDemo=true;preset(73,92,2);
  };
  // Optional study entry. Run the normal cuts and three strokes once,
  // then hand over the live simulation with a patch of sugar still intact.
  function startInBelt(){
    switchField(0,true,true);follow(true);preset(73,92,2);
    for(let i=0;i<9;i++){
      t=lead+.25;animate(t);peelNext();
    }
    t=lead+4;animate(t);
    for(let j=0;j<3;j++){
      const stroke=circle(rig);
      for(let i=0;i<=27;i++){
        const arc=stroke(i);
        if(arc)seq.sweep(Math.round(seq.time(t-lead)),arc);
        t+=1/30;
      }
      t+=1.4;animate(t);
    }
    // The dense entry plays another nine ordinary peels so a return to
    // 1 G can be tried immediately without seeding a synthetic pile.
    if(document.documentElement.getAttribute('data-belt')==='dense'){
      for(let i=0;i<9;i++){
        peelNext();
        t=lead+.64;animate(t);
      }
      t+=1.1;animate(t);
    }
    tempo.start();setPause(throwStudy);hint();
    sound?.reset(shownTick);
  }
  document.addEventListener('pointerdown',()=>{
    if(orbitDemo){orbitDemo=false;hint();}
  });
  $('again').onclick=()=>again();
  $('reset').onclick=reset;
  $('play').onclick=()=>{
    if(t>=until&&gravity<1){durationTo(t+flightSeconds);setPause(false);hint();}
    else if(t>=until)again();else setPause(!paused);
  };
  $('time').oninput=e=>seek(+e.target.value);
  $('slow').onclick=()=>{
    reviewEnd=-1;
    slow=!slow;
    if(tempo.automatic)tempo.start();
    $('slow').setAttribute('aria-pressed',String(slow));
  };
  $('wiggle').onclick=()=>{
    if(gesture)return;
    if(wood.free)watchWood=!watchWood;
    else prying=!prying;
    if(prying&&!explicitCamera)follow(true);
    hint();
  };
  $('tipDrop').onclick=()=>{
    if(phase!=='idle'||primed||gesture)return;
    tipStudy=true;
    seq.start(0,{p:new V(0,.75,0),q:new Q().setFromAxisAngle(new V(0,0,1),2.65)});
    switchField(0,false,true);follow(true);
    // One initial pose and a recorded gravity change. Contact, bounce,
    // bending, rotation and the position at rest all come from the solver.
    seq.advance(630);seq.gravity(630,1);
    t=lead+586/hz;durationTo(t+1.85);
    if(!slow)$('slow').click();
    animate(t);hint();
  };
  const levels=document.querySelectorAll('[data-level]');
  for(const b of levels)b.onclick=()=>{
    level=+b.dataset.level;
    if(!hits&&!primed)hint();
    for(const other of levels)other.setAttribute('aria-pressed',String(other===b));
  };
  for(const b of levels)b.setAttribute('aria-pressed',String(+b.dataset.level===level));
  function commit(g,held){
    if(g.sent||!g.target)return;
    g.sent=true;
    const dx=g.px-g.x,dy=g.y-g.py;
    const {swipe,force,flick}=stroke(dx,dy,g.elapsed??holdMS,g.diameter??canvas.clientWidth,g.force,g.x<innerWidth/2,held);
    examplePending=false;
    const vertical=!held&&Math.abs(dy)>Math.max(9,.045*g.diameter,1.55*Math.abs(dx))?Math.sign(dy):0;
    // With an upright stroke the chosen pressure controls whether the
    // score stays on the apple. The stroke itself supplies the direction.
    const tap=!held&&!vertical&&!flick;
    strike({...g.target,flick,vertical,pressure:g.sensed,tapAt:tap?g.tapAt:undefined,repeat:tap&&g.repeat},
      g.base,vertical&&g.force<1.31?g.force:force,swipe,held);
  }
  // The fruit can rotate through a full turn now. A projected stick
  // behind its silhouette must never steal the next tap on the skin.
  const rodRay=new T.Raycaster();
  function exposedGrip(local,past){
    const view=past?.camera??camera,body=past?.fruit??fruit;
    const point=local.applyMatrix4(wood.free?(past?.rig??rig).matrixWorld:body.matrixWorld);
    if(point.z>body.matrixWorld.elements[14]+.9)return true;
    cast(rodRay,point.clone().project(view),view);
    const front=skin(rodRay,past?.fruit.matrixWorld);
    return !front||front.distance>=rodRay.ray.origin.distanceTo(point)-.046;
  }
  function handle(past){
    if(!past)return spindle(stick,camera,canvas,exposedGrip);
    const rod=spindle(past.stick,past.camera,canvas,p=>exposedGrip(p,past));
    // Test the old silhouette, then take the same height on the live stick.
    rod.gripPoint=(x,y)=>stick.userData.centerline(rod.heightAt(x,y)).applyMatrix4(stick.matrix);
    return rod;
  }
  const turnable=()=>!macro&&!tracking&&!pair&&!grains&&!examplePending;
  function takeWood(e,rod){
    wheel.stop();clearGuide();$('settings').open=false;
    if(phase==='idle'){
      seq.start(initialYaw);pose=idle();phase='play';t=lead;shownTick=0;
      $('transport').hidden=false;
      $('duet').hidden=$('tableDemo').hidden=$('grainDemo').hidden=true;
    }
    durationTo(Math.max(until,t+flightSeconds));
    if(paused)setPause(false,clock);
    const grab=rod.gripPoint(e.clientX,e.clientY);
    if(!wood.free)grab.applyMatrix4(fruit.matrix);
    const z=grab.clone().applyMatrix4(rig.matrixWorld).z;
    const scale=(camera.right-camera.left)/(canvas.clientWidth*camera.zoom*magnification(camera,z));
    const inv=rig.quaternion.clone().invert(),local=fruit.quaternion.clone().invert();
    const axis=new V(rod.tip[0]-rod.root[0],rod.root[1]-rod.tip[1],0).normalize();
    const lateral=new V(axis.y,-axis.x,0).applyQuaternion(inv).applyQuaternion(local).setY(0).normalize();
    const lock={...holdView(.35),wood:true};
    gesture={wood:true,id:e.pointerId,x:e.clientX,y:e.clientY,stamp:e.timeStamp,
      axis,lateral,scale,inv,origin:grab,lock,velocity:new V(),
      sample:{goal:grab.clone(),h:rod.heightAt(e.clientX,e.clientY),rock:new V(),pull:0}};
    const tick=eventTick();
    seq.wood(tick,tick,gesture.sample);
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
    document.body.classList.add('carrying');hint();
  }
  function moveWood(g,e){
    const delta=new V(e.clientX-g.x,g.y-e.clientY,0).multiplyScalar(g.scale);
    const pull=delta.dot(g.axis),side=delta.x*g.axis.y-delta.y*g.axis.x;
    const goal=delta.applyQuaternion(g.inv).add(g.origin);
    const ms=Math.max(8,e.timeStamp-g.stamp);
    if(goal.distanceToSquared(g.sample.goal)>1e-12){
      g.velocity.lerp(goal.clone().sub(g.sample.goal).multiplyScalar(1000/ms).clampLength(0,16),1-Math.exp(-ms/36));
      g.stamp=e.timeStamp;
    }else if(ms>40)g.velocity.multiplyScalar(1-smoothstep(ms,40,145));
    g.sample={goal,h:g.sample.h,rock:g.lateral.clone().multiplyScalar(side),pull:Math.max(0,pull)};
  }
  // Open around the pickup point, not around the centre of the viewport.
  // Invert the same scale for the pointer so a long sweep can carry the
  // centre past the belt without having to drag off the edge of a phone.
  const towSlope=.56,towStart=.16;
  function towWidth(r,screen=false){
    const a=screen?(1-towSlope*towStart)/Math.max(.1,1-towSlope*r):1+towSlope*(r-towStart);
    return clamp(a,1,1.64);
  }
  function takeStick(e,rod){
    wheel.stop();$('settings').open=false;
    document.body.classList.add('carrying');
    if(!hits&&!seq.lifted){
      seq.start(initialYaw);
      pose=idle();phase='play';t=lead;shownTick=0;
      $('transport').hidden=false;
    }
    durationTo(Math.max(until,t+flightSeconds));
    // Keep the live simulation clock. Resetting it spends the first
    // drawing opportunity after a pickup replaying the previous pose.
    if(paused)setPause(false,clock);
    const grip=rod.gripPoint(e.clientX,e.clientY);
    const gripZ=grip.clone().applyMatrix4(fruit.matrixWorld).z;
    const scale=(camera.right-camera.left)/(canvas.clientWidth*camera.zoom*magnification(camera,gripZ));
    const towing=orbiting&&!fixed&&all.some(o=>o.released);
    const lock=holdView(towing?.98:.39);
    if(towing){
      const {left,top,width,height}=canvas.getBoundingClientRect();
      lock.tow={origin:fruit.position.clone(),unit:Math.min(width,height)*scale/2,
        anchor:new V(e.clientX-left-width/2,top+height/2-e.clientY,0).multiplyScalar(scale)};
    }
    gesture={carry:true,id:e.pointerId,x:e.clientX,y:e.clientY,stamp:e.timeStamp,
      grip,scale,origin:fruit.position.clone(),goal:fruit.position.clone(),velocity:new V(),
      inv:rig.quaternion.clone().invert(),lock};
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
    $('duet').hidden=$('tableDemo').hidden=$('grainDemo').hidden=true;
    hint();
  }
  function pullStick(g,e){
    const d=new V(e.clientX-g.x,g.y-e.clientY,0).multiplyScalar(g.scale).applyQuaternion(g.inv);
    if(g.lock.tow)d.multiplyScalar(towWidth(d.length()/g.lock.tow.unit,true));
    const target=g.origin.clone().add(d);
    if(gravity>0)target.y=Math.max(seq.stageAt(shownTick).level-floor-.02,target.y);
    const elapsed=e.timeStamp-g.stamp;
    if(target.distanceToSquared(g.goal)>1e-10){
      const speed=target.clone().sub(g.goal).multiplyScalar(1000/Math.max(14,elapsed));
      // Time-based filtering gives slow mouse and touch releases the
      // same cadence. A stationary fingertip carries no stale flick.
      g.velocity.lerp(speed.clampLength(0,4),1-Math.exp(-Math.max(8,elapsed)/32));
      g.stamp=e.timeStamp;
    }else if(elapsed>32)g.velocity.multiplyScalar(1-smoothstep(elapsed,32,115));
    g.goal.copy(target);
  }
  let gripDirty=false;
  function grip(e,rod){
    trimFuture();
    gripDirty=true;
    if(wood.free||prying)return takeWood(e,rod);
    if(gravity<1||fruit.position.y>seq.stageAt(shownTick).level-floor+.15){
      return takeStick(e,rod);
    }
    gesture={turn:true,id:e.pointerId,x:e.clientX,px:e.clientX,py:e.clientY,stamp:e.timeStamp,span:rod.span,speed:0};
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
    $('duet').hidden=$('tableDemo').hidden=$('grainDemo').hidden=true;
    wheel.start();
    if(phase==='play'&&paused)setPause(false,clock);
    hint();
  }
  function twist(g,e){
    const delta=e.timeStamp-g.stamp;
    if(delta>0){
      if(e.clientX!==g.px||delta>45)g.speed=(e.clientX-g.px)*1000*Math.PI/g.span/delta;
      g.px=e.clientX;g.py=e.clientY;g.stamp=e.timeStamp;
    }
    wheel.drag(Math.PI*(e.clientX-g.x)/g.span);
  }
  // Check the visible frontmost glass before resolving a press on the
  // fruit behind it. Empty space still belongs to the timeline.
  function pickAir(e,aim,past){
    if(gravity!==0||phase!=='play'||!hits||opening||!turnable())return;
    if(aim?.shaft)return;
    const pad=e.pointerType==='touch'?12:e.pointerType==='pen'?5:3;
    // A nearby flake must not steal a grip. A directly touched red face
    // beside the narrow centreline still takes precedence over the handle.
    const {clientX:x,clientY:y,shiftKey:behind}=e,down=e.type==='pointerdown';
    const hit=past?presses.contact(past.frame,x,y,aim?0:pad,behind):
      pickChip(x,y,shownTick,aim?0:pad,down,behind);
    if(hit||aim||!down)return hit;
    return presses?.recent(e.timeStamp,past?.frame,x,y,pad,behind,pickChip);
  }
  function holdView(recover){
    return {eye:camera.position.clone(),zoom:camera.zoom/(framing()*zoom),
      from:eventTick(),lens:(camera.depthSlope||0)/depthPerUnit,recover};
  }
  function startArc(e){
    if(!orbiting||phase!=='play'||opening||!turnable()||!all.some(o=>o.released))return;
    return beginArc(e,canvas,camera,fruit,rig);
  }
  function strokeArc(g,e,end=false){
    const a=g.arc;
    if(!a||g.scrub)return false;
    const sample=traceArc(a,e,end);
    if(!a.claimed)return false;
    if(!g.sweeping){
      g.sweeping=true;clearTimeout(g.timer);g.heldDown=null;
      if(tempo.held)tempo.release();
      if(!g.finger){trimFuture();wheel.stop();}
      else{
        // An arc can start on glass. Hand it back to the orbit solver
        // before steering the ring, without a second release at pointerup.
        const tick=eventTick();
        seq.finger(tick,tick,{...motion(g),release:true,gather:true});
      }
      if(paused)setPause(false,clock);
      if(!fixed){
        g.lock??=holdView(.58);
        g.lock.recover=.58;
      }
      review.hidden=true;hint();
    }
    if(sample){
      seq.sweep(eventTick(),sample);
      if(until<t+flightSeconds)durationTo(t+flightSeconds);
    }
    return true;
  }
  function canChoose(){
    return gesture?.finger?.stack&&!gesture.sweeping&&gesture.moved<=6&&gravity===0;
  }
  function chooseLayer(e,direction){
    const g=gesture,p=pickChip.change(g.finger,direction);
    if(!p)return;
    // Keep the original pointer and camera lock, drop the previous
    // contact's path. Only a new movement can propel the chosen plate.
    const origin={pointerId:g.id,clientX:g.px,clientY:g.py,timeStamp:e.timeStamp};
    Object.assign(g,touchShard(p,origin),{changed:true,arc:startArc(origin)});
    gripDirty=true;hint();
  }
  function beginFinger(p,e){
    trimFuture();wheel.stop();
    gesture=touchShard(p,e);
    // Choosing the rear sheet directly is a selection, just like cycling.
    // Shift over a single sheet still behaves like an ordinary tap.
    gesture.changed=p.index>0;
    gesture.device=e.pointerType;
    gesture.pickedAt=ctx.clock;
    gesture.arc=startArc(e);
    // Re-catching a chip during a pan should not move the picking plane
    // under the fingertip. Record the pickup lens for scrubbing too.
    if(!fixed&&(throwView||orbiting||set.framing!=='study'&&returning(seq.field,shownTick,hz)))
      gesture.lock=holdView(orbiting?.36:.27);
    // Branch at pointer-down, even if capture is lost before the first
    // rendered frame. A cancelled retry must not replay the old fling.
    const tick=eventTick();
    seq.finger(tick,tick,motion(gesture));
    review.hidden=true;
    durationTo(Math.max(until,t+flightSeconds));
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
    if(paused)setPause(false,clock);
    hint();
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||scripted||primed)return;
    reviewEnd=-1;
    clearGuide();
    if(e.isPrimary&&!gesture){
      gripDirty=true;
      const past=turnable()&&presses?.at(e.timeStamp);
      const rod=turnable()&&handle(past);
      const aim=rod&&rod.aim(e.clientX,e.clientY,e.pointerType);
      const target=pickAir(e,aim,past);
      if(target||aim)tour?.stop();
      if(target){beginFinger(target,e);return;}
      if(aim){grip(e,rod);return;}
    }
    if(!e.isPrimary&&e.pointerType==='touch'&&canChoose()){
      chooseLayer(e,1);return;
    }
    if(!e.isPrimary&&gesture&&(tempo.held||gesture.turn)&&!tracking&&!pair&&!grains){
      // Holding with one finger owns the clock. A second fingertip can
      // hit exposed sugar while the first flight is still slowed down.
      const target=find(e.clientX,e.clientY,e.pointerType==='touch'?13:9);
      if(target)commit({target,x:e.clientX,y:e.clientY,px:e.clientX,py:e.clientY,
        base:pose??idle(),force:powers[level]},!gesture.turn);
      return;
    }
    if(!e.isPrimary||gesture)return;
    // The magnified flake may overlap intact film. Never punch through
    // it when holding to examine the reflection or replaying a strike.
    const target=tracking||pair||grains?null:find(e.clientX,e.clientY,e.pointerType==='touch'?13:9);
    if(target)tour?.stop();
    if(!target&&phase==='idle'){$('hint').textContent=gravity===0?'木の串をつかんで引き上げてください':'赤い飴のふくらみに触れてください';return;}
    canvas.setPointerCapture(e.pointerId);
    const playing=phase==='play'&&!paused&&t<until;
    // Measure the player's rhythm before time scaling. Misses on bare
    // skin don't change the speed of fragments already in flight.
    const tapAt=scriptCapture()?ctx.clock*1000:e.timeStamp;
    const gap=tapAt-hit?.tapAt;
    const repeat=playing&&gap>=0&&gap<repeatMS;
    const g=gesture={target,tapAt,repeat,id:e.pointerId,x:e.clientX,y:e.clientY,px:e.clientX,py:e.clientY,t,
      diameter:2*canvas.clientWidth*camera.zoom/(camera.right-camera.left),
      force:powers[level],ceiling:powers[level],playing,down:performance.now(),stamp:e.timeStamp,base:{p:rig.position.clone(),q:rig.quaternion.clone()}};
    sensePressure(g,e);
    if(!target)g.arc=startArc(e);
    if(playing&&target&&!repeat){
      // A press catches a flight already underway without restarting it.
      tempo.hold();hint();
    }
    const heldDown=()=>{
      if(gesture!==g||g.scrub||g.pulling)return;
      g.long=true;
      if(playing){tempo.hold();hint();return;}
      if(g.target)commit(g,true);
      else if(bare)return;
      else if(t>=until)again(true);
      else{if(pair||grains)tempo.start(true);else tempo.hold();setPause(false);hint();}
    };
    // Rendering a single movie frame may take longer than a long press.
    // During frame stepping the supplied clock owns the hold threshold.
    if(scriptCapture()){g.holdAt=ctx.clock+holdMS/1000;g.heldDown=heldDown;}
    else g.timer=setTimeout(heldDown,holdMS);
  };
  // A tap scores or frees a sheet. A flick directs its flight. A longer
  // stroke along the red surface pulls one visible zone at a time. Never
  // interpolate through an opening to an occluded area on the other side.
  function drawAlong(g,x,y,stamp){
    if(!hits||!g.target||g.turn||g.scrub)return;
    const u=g.lastX??g.x,v=g.lastY??g.y,d=Math.hypot(x-u,y-v);
    const first=!g.pulling;
    if(d<Math.max(7,g.diameter*(first?.064:.045)))return;
    if(first&&!panels()&&(stamp-g.stamp<62||isFlick(d,stamp-g.stamp,g.diameter)))return;
    if(!first&&(opening||stamp-g.lastStamp<55))return;
    const point=first&&!g.sent?g.target:find(x,y);
    if(!point)return;
    clearTimeout(g.timer);
    if(first&&tempo.held&&!g.long)tempo.release();
    g.sent=g.pulling=true;
    g.lastX=first?g.x:x;g.lastY=first?g.y:y;g.lastStamp=stamp;
    examplePending=false;
    const swipe=new V(x-u,v-y,0).normalize();
    strike({...point,drag:true,strip:true},g.base,g.force,swipe,g.long&&tempo.held);
  }
  canvas.onpointermove=e=>{
    const g=gesture;
    if(!g&&e.pointerType==='mouse'){
      canvas.style.cursor=turnable()&&handle().accepts(e.clientX,e.clientY)||pickAir(e)?'grab':'';
    }
    if(!g||g.id!==e.pointerId)return;
    if(tour?.scene&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>7)tour.stop();
    if(g.wood||g.carry||g.turn||g.finger||g.arc||g.target)gripDirty=true;
    if(g.wood){moveWood(g,e);return;}
    if(g.arc){
      if(strokeArc(g,e))return;
      if(!g.finger&&!g.scrub){
        const d=Math.hypot(e.clientX-g.x,e.clientY-g.y);
        if(d>7){clearTimeout(g.timer);g.heldDown=null;}
        // Wait for curvature before interpreting a lateral start as a scrub.
        if(!g.arc.outside&&(d<g.arc.scale*.92||g.arc.travel>.40))return;
      }
    }
    if(g.finger){slide(g,e);return;}
    if(g.carry){pullStick(g,e);return;}
    if(g.turn){twist(g,e);return;}
    sensePressure(g,e);
    g.px=e.clientX;g.py=e.clientY;
    drawAlong(g,g.px,g.py,e.timeStamp);
    if(!isGallery&&!g.target&&!g.long&&(g.scrub||Math.abs(g.px-g.x)>8)){
      g.scrub=true;
      seek(g.t+(g.px-g.x)*until/canvas.clientWidth);
    }
  };
  function finishGesture(e,cancel=false){
    const g=gesture;
    if(!g||e&&e.pointerId!==g.id)return;
    gripDirty=true;
    clearTimeout(g.timer);gesture=null;
    if(g.arc&&!cancel&&e)strokeArc(g,e,true);
    if(g.lock&&!g.wood&&set.framing!=='study')releaseView(g.lock,seq.field,shownTick,hz);
    if(g.sweeping){
      canvas.style.cursor='';
      if(g.lock)grips.push({...g.lock,until:eventTick()});
      hint();return;
    }
    if(!isGallery&&g.arc&&!g.finger&&!g.scrub&&!cancel&&e&&!g.long&&Math.abs(e.clientX-g.x)>8){
      seek(g.t+(e.clientX-g.x)*until/canvas.clientWidth);
    }
    if(g.finger){
      canvas.style.cursor='';
      if(g.lock)grips.push({...g.lock,until:eventTick()});
      if(!cancel&&e&&gravity===0){
        slide(g,e);
        if(!g.changed||g.moved>3){
          const tick=eventTick();
          seq.finger(tick,tick,motion(g,e,orbiting));
        }
      }
      hint();return;
    }
    if(g.carry){
      document.body.classList.remove('carrying');
      canvas.style.cursor='';
      if(!cancel)pullStick(g,e);
      const tick=eventTick();
      const v=cancel?new V():g.velocity.multiplyScalar(.34).clampLength(0,1.12);
      seq.carry(tick,tick,null,v,g.grip);
      if(g.lock.tow){
        // Keep both the leading fruit and the trailing group in view
        // for a beat after an abrupt stop. A slow carry can settle sooner.
        const k=Math.max(g.lock.from,tick-hz);
        const travel=seq.world.root[tick].p.distanceTo(seq.world.root[k].p);
        g.lock.recover+=2.71*smoothstep(travel,1.34,2.75);
      }
      grips.push({...g.lock,until:tick});hint();return;
    }
    if(g.wood){
      document.body.classList.remove('carrying');canvas.style.cursor='';
      const tick=eventTick();
      if(!cancel&&e)moveWood(g,e);
      const release=cancel?new V():g.velocity.clone().multiplyScalar(gravity?.57:.26);
      seq.wood(tick,tick,{...g.sample,release});
      grips.push({...g.lock,until:tick});hint();return;
    }
    if(g.turn){
      canvas.style.cursor='';
      if(cancel)wheel.stop();
      else{
        twist(g,e);
        wheel.release(e.timeStamp-g.stamp<45?g.speed:0);
        if(current&&!current.report.damage.strip&&current===tracks&&!opening&&shownTick>=current.epoch+.09*hz){
          const target=loosen(current.held,wheel.speed);
          if(target)strike(target,pose,.6,new V(Math.sign(wheel.speed),0,0));
        }
      }
      if(!hits&&phase==='idle')$('duet').hidden=$('tableDemo').hidden=$('grainDemo').hidden=false;
      hint();return;
    }
    if(tempo.held)tempo.release();
    if(!cancel&&g.pulling&&e)drawAlong(g,e.clientX,e.clientY,e.timeStamp);
    if(!cancel&&g.target&&!g.long&&!g.sent){
      g.px=e.clientX;g.py=e.clientY;
      g.elapsed=e.timeStamp-g.stamp;
      commit(g,false);
    }
    hint();
  }
  canvas.onpointerup=e=>finishGesture(e);
  canvas.onpointercancel=canvas.onlostpointercapture=e=>finishGesture(e,true);
  addEventListener('blur',()=>finishGesture(null,true));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finishGesture(null,true);});
  canvas.onwheel=e=>{
    if(e.deltaY&&canChoose()){
      e.preventDefault();
      // A single trackpad stroke may generate many small wheel events.
      const last=gesture.scrolled;
      gesture.scrolled=e.timeStamp;
      if(last==null||e.timeStamp-last>=95||Math.abs(e.deltaY)>=80)
        chooseLayer(e,Math.sign(e.deltaY));
      return;
    }
    zoom=clamp(zoom*Math.exp(-.001*e.deltaY),.66,2.5);
  };
  canvas.oncontextmenu=e=>e.preventDefault();
  addEventListener('keydown',e=>{
    if(e.repeat||e.defaultPrevented||ui?.open)return;
    if(primed||scripted)return;
    if(e.code==='KeyH'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){view(!viewing());return;}
    if(e.key==='Escape'&&viewing()){view(false);return;}
    if(e.code==='KeyG'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      e.preventDefault();switchField(orbiting?1:0,gravity===0&&!orbiting);return;
    }
    if(e.target.matches('input,button,select,summary'))return;
    if(e.key==='Escape')reset();
    if(e.code==='Space'){e.preventDefault();if(phase==='idle')preset();else $('play').click();}
    if(phase==='play'&&[',','.'].includes(e.key))seek(t+(e.key==='.'?1:-1)/60);
  });
  if(isGallery){
    tour=passage({hz,rig,hit:()=>preset(73,92,2),attract:()=>switchField(0,true),
      peel:()=>{const n=hits;peelNext();return n!==hits;},
      sweep:arc=>seq.sweep(eventTick(),arc)});
    ui=gallery({canvas,tour,view,reset,exposure,clock:()=>ctx.clock,stop:()=>finishGesture(null,true),
      hz,readOrbit:orbitView,quiet:tick=>tableQuiet(seq,tick,hz)});
    sound=candySound(ctx,hz,rig,fruit,camera,outer,caption);
    ui.localize();
    floorStudy?.mount();
    if(study)colorControls(study,()=>{
      // Project new rays onto exactly the current pose, even when paused.
      study.floor();
      prism.update(drawn,set.omitBeam);
    },ui.comparison);
  }
  reset();
  if(scripted){
    document.body.classList.add('clean');
    if(set.grainDemo)grainDemo(false);
    else if(set.duet||set.tableDemo){
      const plan=set.tableDemo?tabletopExample:example;
      exampleHit(plan.first);
      animate(lead+plan.delay/hz);
      exampleHit(plan.second);
      if(set.pair){
        seq.advance(set.tableDemo?plan.delay+210:115);
        const contact=set.tableDemo?seq.tabletop(0):seq.best(0);
        if(contact)seePair(contact,false);
      }
    }else preset();
    if(set.grains){
      seq.advance(tracks.epoch+40);
      const focus=grainFocus(tracks,floor);
      if(focus)inspectGrains(focus,false);
    }
  }
  function contactScreen(){
    if(phase!=='play'||!hit)return null;
    camera.updateMatrixWorld();
    const p=hit.p.clone().applyQuaternion(fruit.quaternion).add(fruit.position).applyQuaternion(pose.q).add(pose.p).project(camera);
    return [(1+p.x)*canvas.clientWidth/2,(1-p.y)*canvas.clientHeight/2];
  }
  function projectedGrains(){
    camera.updateMatrixWorld();
    return drawn.filter(o=>o.parent&&o.released).map(o=>{
      const {mesh,chip,m,parent}=o;
      const p=chip.center.clone().applyQuaternion(mesh.quaternion).add(mesh.position)
        .applyQuaternion(rig.quaternion).add(rig.position).project(camera);
      return {parent:parent.chip.id,primary:!!o.primary,massMG:1000*m.mass,diameterMM:76*o.part.radius,
        x:(p.x+1)*canvas.width/2,y:(1-p.y)*canvas.height/2,
        radius:o.part.radius*camera.zoom*canvas.width/(camera.right-camera.left)};
    });
  }
  // Optional measurement, evaluated only by the inspection tools. Fixed
  // mesh indices distinguish actual rotation from camera magnification.
  function airView(checkPick=false){
    const point=new V();
    const show=p=>{
      const scale=magnification(camera,p.z);
      p.project(camera);
      return [(p.x+1)*canvas.width/2,(1-p.y)*canvas.height/2,scale];
    };
    const center=show(point.setFromMatrixPosition(fruit.matrixWorld));
    const pieces=[];
    for(const {chip,mesh,part,released,split} of all){
      if(!released||split||chip.fine||part.radius<.055)continue;
      const world=p=>p.applyQuaternion(mesh.quaternion).add(mesh.position).applyMatrix4(rig.matrixWorld);
      const pos=world(point.copy(chip.center));
      const dz=pos.z-(camera.position.z-18),xy=show(pos);
      const {position}=mesh.geometry.attributes;
      // Opposed points on the longest local bounding axis. Walk the
      // index buffer only once per shard, never the unused cut vertices.
      if(!part.measureEnds){
        const limits=[Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity],ends=[];
        for(const i of mesh.geometry.index.array){
          for(let j=0;j<3;j++){
            const v=position.getComponent(i,j);
            if(v<limits[2*j]){limits[2*j]=v;ends[2*j]=i;}
            if(v>limits[2*j+1]){limits[2*j+1]=v;ends[2*j+1]=i;}
          }
        }
        const j=[0,2,4].sort((a,b)=>limits[b+1]-limits[b]-(limits[a+1]-limits[a]))[0];
        part.measureEnds=ends.slice(j,j+2);
      }
      const ends=part.measureEnds.map(i=>show(world(point.fromBufferAttribute(position,i))));
      const visible=checkPick?pickChip(xy[0],xy[1],shownTick)?.item.chip===chip:undefined;
      pieces.push({id:chip.id,hit:chip.batch.id,area:part.area,r:part.radius,dz,xy,ends,indices:part.measureEnds,visible});
    }
    return {center,pieces};
  }
  function landed(c){
    if(!seq.field.stages.length||c.fine)return c.landing<=shownTick;
    const latest=seq.field.stages.findLast(s=>s.tick<=shownTick);
    if(latest&&!latest.solid)return false;
    return c.landings?.some(k=>k>=(latest?.tick??0)&&k<=shownTick)??false;
  }
  // Measure the rendered centres (including ballistic flakes). No animation
  // state is read from the future when inspecting a rewound frame.
  function orbitView(){
    const lattice=[];
    for(const o of drawn){
      if(!o.released)continue;
      const center=o.chip.center.clone().applyQuaternion(o.mesh.quaternion)
        .add(o.mesh.position).sub(fruit.position).applyQuaternion(rig.quaternion);
      lattice.push({p:center.toArray(),r:o.part.radius,fine:!!(o.chip.fine||o.parent),
        hit:o.chip.batch?.id,id:o.chip.id});
    }
    const strokes=seq.field.sweeps.filter(e=>e.tick<=shownTick);
    const axis=strokes.findLast(e=>e.s.axis)?.s.axis.clone().applyQuaternion(rig.quaternion);
    return {lattice,sweep:strokes.reduce((n,e)=>n+(e.s.angle??0),0),axis:axis?.toArray(),
      flicks:strokes.filter(e=>e.s.dir).length,orbiting};
  }
  preparing('白い空間に光を入れています');
  return {scene,camera,projectedGrains,airView,orbitView,visibleSugar:locate,
    orbitContacts:()=>seq.world.deflections.filter(e=>e.tick<=shownTick),
    joinView:()=>seq.world.chips.filter(c=>c.join?.tick<=shownTick).map(c=>({
      hit:c.batch.id,id:c.id,coherence:c.batch.flow.coherence,count:c.batch.flow.count,...c.join})),
    woodEvents:()=>seq.world.stick.impacts.filter(e=>e.tick<=shownTick),
    appleHits:()=>seq.world.appleHits.filter(e=>e.tick<=shownTick),
    interactions:()=>({strokes:seq.world.interaction.strokes,contacts:seq.world.interaction.contacts}),
    // Keep backlogged frames from delaying the next finger press.
    // Capture, slow motion and the solver clock are independent of this.
    maxQueuedFrames:()=>!scriptCapture()&&(history.finish||drawn.length>100||gravity===1&&drawn.length>=32)?2:0,
    pendingInputFrame:()=>gripDirty&&!scriptCapture(),
    inspection:()=>({contacts:seq.world.crossings,ground:seq.world.ground,lipContacts:seq.world.lipContacts,
    root:seq.world.root.map(o=>o&&[...o.p.toArray(),...o.q.toArray()]),
        pieces:all.map(({chip:c})=>({hit:c.batch.id,id:c.id,kind:c.part.kind,start:c.frame,landing:c.landing,
          path:c.track.map(o=>o?.p.toArray())}))}),state:()=>({phase,hits,gravity,orbiting,passage:tour?.scene,illumination:stageLight?.state(),
          light:exposure?.choice,lightChanging:exposure?.changing,lightPhase:exposure?.phase,lightMorning:exposure?.morning,
          lightOpening:exposure?.opening,
          archive:archive?.state(),daylight:room.air.value,ribbons:prism.state(),controls:seq.field.changes.slice(),carrying:!!gesture?.carry,
      finger:gesture?.finger?[gesture.finger.hit,gesture.finger.id]:null,
      nearFocus:sugar.soft.mesh.visible,eye:camera.position.toArray(),magnification:camera.zoom,depth:camera.depthSlope??0,
      throwView,floorCorrectionMM:floorCorrection*38,
      stage:{...entry.show(seq.stageAt(shownTick),ctx.clock),visible:table.plane.visible,actualY:table.plane.position.y},
      wood:{...wood.report(seq.stageAt(shownTick).solid?seq.stageAt(shownTick).level:-Infinity),
        prying,watchWood,grabbing:!!gesture?.wood},
      fruitPosition:fruit.position.toArray(),fruitRotation:fruit.quaternion.toArray(),
      holding:tempo.held,rate:tempo.rate*timeScale(),lost:history.lost.size,attachedMass:seq.world.coatingMass,remainingZones:history.finish?.left,remainingArea:history.remaining,queued:0,settled:all.filter(o=>o.chip.batch.id<hits&&landed(o.chip)).length,
      autoSlow:autoSlow.checked,autoActive:tempo.automatic,cue:hit?.cue,
      visualFrame,profile,opening:!!opening,shownTick,tick:seq.tick,epochs:groups.map(g=>g.epoch),
      finished,guiding,hasMark:!!mark,dragging:!!gesture?.pulling,yaw:heading(fruit.quaternion),turning:wheel.moving,gripped:wheel.grip,stick:handle(),until,
      peeledByTurn:!!hit?.fromTurn,
      renderedChips:drawn.length,powder:drawn.filter(o=>(o.parent||o.part.kind==='dust')&&o.released).length,
      pressed:!!(gesture&&!gesture.sent&&!gesture.long&&gesture.target?.p),
      grainLens:!!grains,viewing:viewing(),grainFocus:grains?.point.toArray(),grainLanding:grains?.at,
      airborne:all.filter(o=>o.chip.frame<=shownTick&&!landed(o.chip)).length,
      releasedNow:opening?0:tracks?.chips.filter(c=>c.frame<=shownTick).length??0,
      pending:seq.world.pending,total:all.length,analytic:all.filter(o=>o.chip.fine).length,massError:hits?seq.world.massError():0,
      impact:seq.best(runStart),paired:!!pair,collisions:seq.world.crossings.length,rimContacts:seq.world.lipContacts.length,
      tableContact:seq.tabletop(runStart),onTable:!!pair?.ground,bare,pressure:hit?.pressure,flick:hit?.flick??0,lip:hit?.lip,
      paused,t,level,fixed,slow,macro,tracking,mm,bend:sugar.deflection.value,caustic:table.enabled.value,concentrate:prism.concentrate.value,
      dye:dye.value,contact:contactScreen(),force:hit?.force,col:hit?.col,row:hit?.row,report:opening?.report??tracks?.report}),
    resize(w,h){
      presses?.invalidate();
      const u=1.59/Math.min(w,h);
      Object.assign(camera,{left:-w*u,right:w*u,top:h*u,bottom:-h*u});
      setLens(camera,(camera.depthSlope||0)/depthPerUnit);
    },
    update(time){
      exposure?.update(ctx.clock);
      gripDirty=false;
      if(primed){
        primed.dispose();primed=null;
        if(!enterBelt)entered=ctx.clock;
        preparing('もうすぐ触れられます');
        document.body.classList.remove('preparing');
        if(!scripted)hint();
      }
      if(enterBelt){enterBelt=false;startInBelt();}
      if(gesture?.heldDown&&ctx.clock>=gesture.holdAt){
        const fire=gesture.heldDown;gesture.heldDown=null;fire();
      }
      if(phase==='idle'){
        if(wheel.moving)initialYaw+=wheel.step(clockDelta());
        atBase(gesture?.base??idle());
      }else{
        if(scripted)t=time;
        else if(!paused){
          // Keep an expensive first draw or another strike from
          // advancing straight past the entire 0.1 s release interval.
          const seconds=clockDelta();
          // Start the automatic cue on the visible hit. The geometry
          // preparation fence must not consume its full-speed lead-in.
          const waiting=tempo.automatic&&opening?.presenting&&!scriptCapture();
          const dt=tempo.advance(waiting?0:seconds)*timeScale();
          // Sample the first physically separated chip instead of stepping
          // past it in a long frame. Carry the remaining C time forward.
          const elapsed=(t<lead+.31?Math.min(dt,1/30):dt)+carry;
          let step=elapsed;
          if(opening?.presenting&&!scriptCapture())step=0;
          if(opening?.shown&&t===lead&&!scriptCapture())step=Math.min(step,(Math.min(12,opening.firstRelease)+1)/hz);
          // A late frame could combine the entire carried interval and
          // the next frame in one solver call, skipping the first flight.
          // Spread the backlog over frames until the new pieces clear the
          // surface. Offline renders keep their exact supplied sample time.
          if(!scriptCapture()&&carry>0&&t>=lead&&t<lead+.10&&!opening){
            step=Math.min(step,1/30);
          }
          carry=Math.min(.032,elapsed-step);
          const next=t+step;
          if(gesture?.finger&&!gesture.sweeping&&next>t){
            const from=eventTick(),to=seq.align(Math.ceil(seq.time(next-lead)-1e-7));
            if(to>from)seq.finger(from,to,motion(gesture));
            if(next>until-.5)durationTo(next+flightSeconds);
          }
          if(gesture?.wood&&next>t){
            const from=eventTick(),to=seq.align(Math.ceil(seq.time(next-lead)-1e-7));
            if(to>from)seq.wood(from,to,gesture.sample);
            if(next>until-.5)durationTo(next+flightSeconds);
          }
          if(gesture?.carry&&next>t){
            const from=eventTick(),to=seq.align(Math.ceil(seq.time(next-lead)-1e-7));
            if(to>from)seq.carry(from,to,gesture.goal);
            if(next>until-.5)durationTo(next+flightSeconds);
          }
          if(wheel.moving&&next>t&&(tracks||seq.lifted)){
            flush();
            const from=seq.align(Math.ceil(shownTick-1e-7)),to=seq.align(Math.ceil(seq.time(next-lead)-1e-7));
            if(to>from)seq.turn(from,to,wheel.step((to-from)/hz));
            if(next>until-.2)durationTo(next+.22);
          }
          // Free flight continues even before the first chip separates.
          if(gravity===0&&next>until-.5&&!reviewing()&&!pair&&!tracking&&!grains)
            durationTo(until+flightSeconds);
          t=Math.min(until,next);
          if(t>=until&&!tempo.held&&!wheel.moving&&!gesture?.carry&&!gesture?.wood){
            setPause(true);hint();
          }
        }
        if(examplePending&&t>=lead+examplePending.delay/hz){
          const plan=examplePending;
          examplePending=false;
          const rest=t-lead-plan.delay/hz;
          animate(lead+plan.delay/hz);
          const held=tempo.held;
          exampleHit(plan.second,held);
          t=lead+rest;
        }
        animate(t);
        sound?.frame(shownTick,seq,paused,tempo.rate*timeScale());
        if(tour?.scene&&!paused&&!opening&&!gesture)tour.step(shownTick,t-lead,hits,tracks?.report.damage.remaining);
        if(orbitDemo&&!paused&&!opening&&t>=lead+.19){
          const n=hits;
          if(tracks?.report.damage.remaining!==0)peelNext();
          if(n===hits||tracks?.report.damage.remaining===0){orbitDemo=false;hint();}
        }
      }
      $('tempo').hidden=!reviewing()&&!tempo.held&&tempo.rate>=.999;
      if(!$('tempo').hidden)$('tempo').textContent='× '+(tempo.rate*timeScale()).toFixed(2);
      if(ui)ui.update({phase,hits,gravity,orbiting,paused,finished,prying,bare,gesture,camera,
        fruit,drawn,scored:(opening?.report??(parked()?current:tracks)?.report)?.damage?.scored,
        layers:pickChip.layers,
        tick:shownTick,atEnd:paused&&t>=until-1e-6,loose:wood.free,
        direction:guideToGlass(seq,shownTick,rig,ctx.clock,
          finished&&!wood.free&&gravity===0&&nearby<9),
        pieces:all.some(o=>o.released&&!o.split&&o.part.kind!=='dust'),clock:ctx.clock,nearby,
        band:stageLight.state().band,slow:tempo.held||slow});
      if(presses){
        if(phase==='play'&&!paused&&!opening&&turnable())presses.record(shownTick,gravity===0&&hits>0);
        else presses.invalidate();
      }
      clock=ctx.clock;
      function clockDelta(){return clamp(ctx.clock-(clock??ctx.clock),0,.1);}
    }};
},{loop:end,fps:60,background:'#fffaf3'}).catch(error=>{
  unavailable();
  throw error;
});
