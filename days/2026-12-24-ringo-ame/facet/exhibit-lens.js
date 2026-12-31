import {Euler,MathUtils} from 'three/webgpu';
import {depthPerUnit} from './pursuit.js';
import {innerReach,outerReach} from './orbits.js';

const {lerp,smoothstep:ease}=MathUtils;

// Only the view of the room moves. The root track, skewer seat, sun and
// sugar retain their own coordinates. A press takes the visible pose.
export function exhibitLens(){
  let still,arrival;
  function reset(){still=arrival=undefined;}
  function opening(base,age,tour){
    if(tour){
      // The performance uses a fixed strike. Ease out the previous view
      // separately, so starting it later cannot change the impact normal.
      arrival=still;
      return;
    }
    still=undefined;
    if(!(age>1))return;
    const u=age-1,weight=ease(u,0,2.7);
    base.p.x+=.057*weight*Math.sin(.364*u);
    base.p.y+=.048*weight*Math.sin(.488*u);
    base.q.setFromEuler(new Euler(.34+.046*weight*Math.sin(.29*u),
      -.25+.168*weight*Math.sin(.376*u),.066*weight*Math.sin(.42*u),'XYZ'));
    still=base;
  }
  function join(rig,seconds){
    // The C slow motion stretches the first 240 ms to about a second.
    if(!arrival||seconds>=.24)return;
    const blend=1-ease(seconds,0,.24);
    rig.position.lerp(arrival.p,blend);
    rig.quaternion.slerp(arrival.q,blend);
  }
  return {opening,join,reset};
}

// Large plates coasting together define the visual plane. Sample on the
// solver timeline and keep its final width through the switch back to the
// table: the room lighting's live band value goes to zero on that click.
function coherence(seq,k,axis){
  const center=seq.world.root[k]?.p;
  if(!center||!axis)return 0;
  let weight=0,sum=0;
  for(const {chip:c} of seq.items){
    if(c.fine||c.part.radius<.075)continue;
    const p=c.track[k-c.frame]?.p;
    if(!p)continue;
    const x=p.x-center.x,y=p.y-center.y,z=p.z-center.z;
    const r=Math.sqrt(x*x+y*y+z*z);
    if(r<.01||r>=outerReach)continue;
    const w=Math.min(.32,c.part.radius)*(1-ease(r,innerReach,outerReach));
    sum+=w*Math.abs(x*axis.x+y*axis.y+z*axis.z)/r;
    weight+=w;
  }
  return weight?ease(weight,.2,1.12)*(1-ease(sum/weight,.21,.39)):0;
}

// Grow into a wider, quieter shot only as real arcs accumulate. Read the
// existing strokes on the solver clock. No live lerp, no camera animation
// triggered by the gravity button, and no moving a plate to fill a gap.
export function revealRing(camera,lens,seq,tick,hz,loc,zoom,hand,nearby){
  if(nearby<=3)return lens;
  const {orbits,sweeps}=seq.field;
  const on=orbits.findLast(o=>o.active&&o.tick<=tick);
  if(!on||!sweeps.length)return lens;
  const off=orbits.find(o=>o.tick>on.tick&&!o.active&&o.tick<=tick);
  const hold=off?1-ease((tick-off.tick)/hz,0,.52):1;
  if(!hold)return lens;
  let arc=0,free=1,settled=0,axis;
  for(let i=sweeps.length-1;i>=0;i--){
    const e=sweeps[i];
    if(e.tick<on.tick)break;
    if(e.tick>tick)continue;
    const age=(tick-e.tick)/hz;
    if(e.s.axis){
      arc+=e.s.angle*ease(age,.14,2.15);
      settled+=e.s.angle*ease(age,1.1,3.24);
      axis??=e.s.axis;
    }
    else if(e.s.dir)free=Math.min(free,1-ease(age,0,.23)*(1-ease(age,.65,2.1)));
    if(arc>=5.6&&settled>=5.6&&age>2.1)break;
  }
  const strength=hold*free*(1-(hand?.blend??0))*ease(arc,.48,5.6)*ease(lens,.15,.52)*ease(nearby,3,12);
  if(!strength)return lens;
  const wide=ease(camera.right/camera.top,.74,1.44);
  const rest=lerp(.454,.493,wide)*zoom;
  // Min keeps the extra space already bought by the existing camera for
  // an escaping plate. Keep a little of the measured asymmetry in frame.
  camera.zoom=lerp(camera.zoom,Math.min(camera.zoom*.972,rest),strength);
  camera.position.x=lerp(camera.position.x,loc.x,.6*strength);
  camera.position.y=lerp(camera.position.y,loc.y+.035,.62*strength);
  lens=lerp(lens,Math.max(lens,.131/depthPerUnit),strength);
  // Give the hand room for the second arc. As the actual belt flattens,
  // move a little closer *only* in the space available in landscape.
  // Retain the escape and catch limits of the tracking camera. Fade back
  // to the original lens as soon as the pieces spread again.
  const enter=strength*ease(settled,3.25,5.6);
  if(!enter)return lens;
  const k=Math.floor(off?.tick??tick);
  const shape=(coherence(seq,k,axis)+coherence(seq,k-Math.round(hz*.24),axis))*.5;
  // Stop following individual pieces once the plane reads as a belt.
  const gather=enter*ease(shape,.08,.52);
  if(gather){
    camera.zoom*=1+.082*wide*gather;
    const slope=lerp(.14,.147,wide);
    lens=lerp(lens,Math.max(lens,slope/depthPerUnit),gather);
  }
  return lens;
}

// Count only free, substantial pieces still inside the actual field.
// The running total includes grains and plates long since lost to space.
export function inReach(seq,tick,hz,gravity){
  if(gravity>0){
    const last=seq.field.orbits.findLast(o=>o.tick<=tick);
    if(!last||tick-last.tick>.52*hz)return 0;
  }
  const k=Math.floor(tick),root=seq.world.root[k]?.p;
  if(!root)return 0;
  let n=0;
  for(const {chip:c,split,released} of seq.items){
    if(!released||split||c.fine||c.part.radius<.046)continue;
    const p=c.track[k-c.frame]?.p;
    if(p)n+=1-ease(p.distanceTo(root),innerReach,outerReach);
  }
  return n;
}
