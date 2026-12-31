import {MathUtils,Vector3} from 'three/webgpu';
import {expansion,innerReach,outerReach} from './orbits.js';
import {depthPerUnit} from './pursuit.js';
import {orbitWeight} from './orbit-return.js';

const {clamp,lerp,smoothstep}=MathUtils;
const p=new Vector3();

// Leave a short window to intercept the one plate a finger launched.
// Unassisted departures still have no camera authority. Keep an escaping
// plate reachable until it has actually crossed the edge, then let it go.
function interception(seq,pose,tick,hz,camera){
  const event=seq.world.interaction.strokes.findLast(s=>s.tick<=tick);
  if(event?.power==null)return;
  const age=(tick-event.tick)/hz;
  if(age>=4.8)return;
  const [hit,id]=event.source;
  const c=seq.history[hit-1]?.chips.find(c=>c.id===id);
  const k=Math.floor(tick),root=seq.world.root[k]?.p,a=c?.track[k-c.frame];
  if(!a||!root)return;
  p.subVectors(a.p,root).applyQuaternion(pose.q);
  const r=p.length(),extent=Math.hypot(p.x,p.y);
  const stop=seq.field.orbits.find(s=>!s.active&&s.tick>=event.tick&&s.tick<=tick);
  const fade=stop?1-smoothstep((tick-stop.tick)/hz,0,.44):1;
  const visible=fade*smoothstep(age,0,.44)*(1-smoothstep(age,3.3,4.8))*
    (1-smoothstep(r,5.72,7.98))*smoothstep(extent,1.15,2.42);
  if(!visible)return;
  const amount=clamp((r-2.05)/2.55,0,1)*visible;
  const shift=amount*Math.min(.97,.27*extent)/extent;
  const room=clamp((Math.max(Math.abs(p.x)/camera.right,Math.abs(p.y)/camera.top)-.98)*.49,.32,1);
  return {x:shift*p.x,y:shift*p.y,pull:amount*room};
}

// Delay the push-in until after impact. Reversing the switch midway starts
// with the exact current amount, including a return during the first fall.
function tableWeight(stages,tick,hz){
  let from=0,t0=0,solid=false;
  const at=k=>lerp(from,solid?1:0,smoothstep((k-t0)/hz,solid?.63:0,solid?2.04:.87));
  for(const stage of stages){
    if(stage.tick>tick)break;
    from=at(stage.tick);t0=stage.tick;solid=stage.solid;
  }
  return at(tick);
}

// The incoming elliptic orbits have different impact speeds. Make room
// before contact, then fit the actual pile until it begins to lift again.
function landing(seq,pose,tick,hz,camera,flight,zoom,samples){
  const {stages}=seq.field;
  const last=stages.findLastIndex(s=>s.solid&&s.tick<=tick);
  const release=stages[last+1];
  if(last<0||release&&tick-release.tick>=1.64*hz)return zoom;
  // Fit the recent motion of the pile. A handful of fast plates can
  // all leave the lens in a single frame. Average their zoom limits, not
  // their positions. Keep the current easing, focus and orientation so the
  // camera still follows the fruit immediately, even on a reverse switch.
  let fit=0;
  for(let i=0;i<samples;i++){
    const k=Math.floor(tick-i*hz/60);
    fit+=pileZoom(seq,pose,k,tick,hz,camera,flight,zoom,last);
  }
  return fit/samples;
}

function pileZoom(seq,pose,k,tick,hz,camera,flight,zoom,last){
  const {stages}=seq.field,root=seq.world.root[k]?.p;
  if(!root)return zoom;
  let extent=0,count=0;
  for(const {chip:c} of seq.items){
    const a=c.track[k-c.frame];
    if(c.fine||!a||c.part.radius<.085)continue;
    p.subVectors(a.p,root);
    const weight=1-smoothstep(p.length(),4.34,5.65);
    if(!weight)continue;
    count+=weight;
    p.applyQuaternion(pose.q);
    const size=c.part.radius*.84;
    const d=Math.max((Math.abs(p.x)+size)/camera.right,(Math.abs(p.y-.18)+size)/camera.top);
    extent=Math.max(extent,weight*d/Math.max(.65,1-depthPerUnit*.64*flight*p.z));
  }
  // Another return can start before the last wide shot has eased out.
  // Keep the wider framing while they overlap. Use recorded gravity
  // ticks so playback and seeking agree.
  let target=zoom;
  for(let i=last;i>=0;i--){
    const fall=stages[i];
    if(!fall.solid)continue;
    const lift=stages[i+1];
    if(lift&&tick-lift.tick>=1.64*hz)break;
    const age=(tick-fall.tick)/hz;
    const blend=smoothstep(age,0,.44)*(lift?1-smoothstep((tick-lift.tick)/hz,.67,1.64):1);
    const scatter=(1-smoothstep(age,.72,1.60))*smoothstep(count,3,14);
    const limit=Math.min(lerp(.59,.404,scatter),.911/Math.max(1,extent));
    target=Math.min(target,lerp(zoom,Math.min(zoom,Math.max(.35,limit)),blend));
  }
  return target;
}

// Measure the moving plates, not the number of gestures. A band seen
// end-on and a tilted band need different headroom. Ignore dust and let
// a departing plate give up its influence before it leaves the field.
function composition(seq,rotation,k,hz,camera){
  const {stages,sweeps}=seq.field,root=seq.world.root[k]?.p;
  const ground=stages.findLast(x=>x.solid&&x.tick<=k)?.tick??-1;
  const arc=sweeps.findLast(e=>e.tick<=k&&e.s.axis);
  const axis=arc?.s.axis;
  const retained=axis&&arc.tick<ground?1-smoothstep((k-ground)/hz,0,.65):1;
  let count=0,w=0,spread=0,rim=0,x=0,y=0,left=0,right=0,top=0,bottom=0;
  if(root)for(const {chip:c} of seq.items){
    if(c.fine||k<c.frame)continue;
    const a=c.track[k-c.frame];
    if(!a)continue;
    const size=c.part.radius;
    const gain=smoothstep((k-c.frame)/hz,.35,1.42);
    if(!gain)continue;
    p.subVectors(a.p,root);
    const r=p.length(),near=1-smoothstep(r,innerReach,outerReach);
    count+=gain*near;
    if(!near||size<.065)continue;
    const importance=near*gain*smoothstep(size,.065,.15);
    rim+=importance*smoothstep(r,innerReach,3.62);
    const weight=importance*Math.min(.31,size);
    if(axis)spread+=weight*Math.abs(p.dot(axis))/Math.max(.01,r);
    p.applyQuaternion(rotation);
    const scale=1/Math.max(.60,1-depthPerUnit*.64*p.z);
    const px=p.x*scale,py=p.y*scale,d=size*scale;
    w+=weight;x+=weight*px;y+=weight*py;
    left=Math.max(left,importance*(d-px));right=Math.max(right,importance*(d+px));
    top=Math.max(top,importance*(d+py));bottom=Math.max(bottom,importance*(d-py));
  }
  const band=axis&&w?retained*(1-smoothstep(spread/w,.13,.41))*smoothstep(count,3,14):0;
  // Keep the fruit as the pivot. Use a small amount of negative space
  // opposite the densest part of the ring, even when one side is empty.
  const cx=clamp(.105*(right-left)+.10*x/Math.max(1,w),-.24,.24);
  const cy=clamp(.095*(top-bottom)+.085*y/Math.max(1,w),-.18,.18);
  const halfWidth=Math.max(right-cx,left+cx,1);
  const halfHeight=Math.max(top-cy,bottom+cy,1);
  const width=.94*camera.right/halfWidth,height=.845*camera.top/halfHeight;
  const typical=(.475+.089*band)/(1+.77*(expansion(count)-1));
  // A single outlier may buy some room, never a zoom to infinity.
  const z=clamp(Math.min(typical,width,height),typical*.855,typical);
  // Widen for a group crossing the fringe. A lone runaway never drives
  // the lens. Beyond outerReach it contributes nothing, even on re-entry.
  const crossing=smoothstep(rim,.9,Math.max(4,count*.23));
  return {x:cx,y:cy,z:lerp(lerp(.6,z,smoothstep(count,0,7)),.389,crossing)};
}

// A short causal filter over simulation tracks. It has no frame-to-frame
// state, so scrubbing, 30 fps capture and a live view agree.
export function frameOrbits(camera,seq,pose,loc,tick,hz,lens,zoom,baseZoom,flight,study=false){
  const first=seq.items.find(o=>o.released);
  if(!first)return lens;
  const start=seq.field.orbits.find((o,i,a)=>o.active&&o.tick<=tick&&
    (a[i+1]?.tick??Infinity)>first.chip.frame);
  if(!start)return lens;
  const origin=Math.max(start.tick,first.chip.frame);
  const wide=study?smoothstep((tick-origin)/hz,.30,1.98):orbitWeight(seq.field,origin,tick,hz);
  if(!wide)return lens;
  const table=tableWeight(seq.field.stages,tick,hz);
  let x=0,y=0,z=0,sum=0;
  for(let i=0;i<11;i++){
    const k=Math.max(origin,Math.floor(tick-i*.081*hz));
    const q=composition(seq,pose.q,k,hz,camera);
    const a=(i+1)*(11-i)**2;
    x+=a*q.x;y+=a*q.y;z+=a*q.z;sum+=a;
  }
  const free=1-table;
  const sx=clamp(camera.position.x-loc.x,-.6,.6);
  const sy=clamp(camera.position.y-loc.y,-.6,.6);
  // On a tall screen a resting pile spreads across the short axis.
  // Keep side room for the first moment the perspective lens opens.
  const portrait=smoothstep(camera.top/camera.right,1.04,1.68);
  let target=lerp(z/sum,lerp(.562,.49,portrait),table);
  // At the start of the push-in the pile can contract at the same time.
  // Spread its contribution over 400 ms. Keep the material study's lens.
  target=landing(seq,pose,tick,hz,camera,flight,target,study?16:24);
  const hand=interception(seq,pose,tick,hz,camera);
  if(hand)target=lerp(target,Math.min(target,.332),hand.pull);
  camera.zoom=lerp(camera.zoom,Math.min(baseZoom,target*zoom),wide);
  camera.position.x=lerp(camera.position.x,loc.x+free*x/sum+.24*sx+(hand?.x??0),wide);
  camera.position.y=lerp(camera.position.y,loc.y+.063+free*y/sum+.21*sy+.115*table+(hand?.y??0),wide);
  return lerp(lens,(.64-.31*(hand?.pull??0))*flight,wide);
}
