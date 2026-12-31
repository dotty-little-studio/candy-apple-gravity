import {MathUtils,Quaternion} from 'three/webgpu';

const {clamp,lerp,smoothstep}=MathUtils;

// In apple radii. Reserve room for the dense part of the orbit plus the
// normal approach of the stone. A free shard can travel much farther.
const localDrop=3.6;
const spanFor=(hz,reveal,speed)=>Math.max(1,Math.round(hz*(.09+.39*reveal)/(1+.12*speed)));
const margin=(hz,reveal,speed,span)=>.012+reveal*.88+speed*span/hz*.78;

export function landingPlan(from,depth,hz){
  const reveal=Math.max(from.open,from.light);
  let span=spanFor(hz,reveal,depth.speed);
  const clearance=margin(hz,reveal,depth.speed,span);
  let level=clamp(from.level,depth.low-2.1-clearance,depth.low-clearance);
  const body=depth.anchor;
  if(body&&level<body.y-localDrop){
    // The fruit and both ends of the skewer retain their full clearance.
    // Speed of an escaping flake must not shorten this approach either.
    span=spanFor(hz,reveal,body.speed);
    const room=margin(hz,reveal,body.speed,span);
    level=Math.min(body.y-localDrop,body.low-room);
  }
  const startY=lerp(from.y,level-.78,smoothstep(from.open,.60,1));
  const catchY=depth.low<level+.012?depth.low-.012:undefined;
  return {level,startY,span,catchY};
}

// Sweep up from below the lowest debris before the 1 G ramp begins.
// Use physics ticks for both the rigid bodies and the smaller grains.
export function supportAt(stage,tick){
  if(stage.catchY==null)return stage.level;
  const t=(tick-stage.tick)/stage.span;
  return lerp(stage.catchY,stage.level,smoothstep(t,0,.44));
}

// A translating fixed collider cannot sweep a sleeping body by itself.
// Seat the full rotated shell on the advancing surface without converting
// the room's motion into a launch. Horizontal velocity and spin survive.
export function catchShards(active,level,support){
  for(const c of active){
    const body=c.body,p=body.translation();
    if(p.y>level+2*c.part.radius+.12)continue;
    const gap=p.y+support(c,new Quaternion().copy(body.rotation()))-level;
    if(gap>=0)continue;
    p.y-=gap;
    body.setTranslation(p,true);
    const v=body.linvel();
    if(v.y<0){v.y=0;body.setLinvel(v,true);}
  }
}
