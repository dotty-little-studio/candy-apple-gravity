// Free camera, in the same room and 360 Hz clock as the apple. Everything
// here is reconstructed from past samples, including while scrubbing.
import {MathUtils} from 'three/webgpu';
import {sunRay} from './sunlight.js';
const {clamp,smoothstep,lerp}=MathUtils;
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];

export function subject(seq,stroke,tick){
  const trail=[{key:stroke.source,tick:stroke.tick}];
  const events=seq.world.interaction.contacts;
  let start=events.length;
  while(start&&events[start-1].tick>=stroke.tick)start--;
  for(let i=start;i<events.length;i++){
    const e=events[i];
    if(e.tick>tick)break;
    if(e.stroke!==stroke.tick||!e.transfer||!same(e.source,trail.at(-1).key))continue;
    trail.push({key:e.other,tick:e.tick});
  }
  return trail;
}

function look(seq,key,tick,hz,fruit,rotation,slope){
  const c=seq.history[key[0]-1]?.chips.find(c=>c.id===key[1]);
  if(!c||!c.track.length||c.frame>tick)return;
  function offset(track,t){
    const k=clamp(t,0,track.length-1),i=Math.floor(k);
    return track[i].p.clone().lerp(track[i+1]?.p??track[i].p,k-i);
  }
  const t=tick-c.frame,lookback=Math.min(.105*hz,t);
  const p=offset(c.track,t).sub(fruit.position);
  // Room-space envelope of a possible solar footprint. A gently
  // varying bound keeps the lens from pulsing on each specular glint.
  const along=-p.dot(sunRay),across=Math.sqrt(Math.max(0,p.lengthSq()-along*along));
  const light=smoothstep(along,.28,.97)*(1-smoothstep(along,2.95,4.45))*
    (1-smoothstep(across,.57,1.22+c.part.radius));
  const old=offset(c.track,t-lookback).sub(offset(seq.world.root,tick-lookback));
  const motion=p.clone().sub(old).applyQuaternion(rotation);
  p.applyQuaternion(rotation);
  // Leave space ahead of a flick, bounded even at a grazing collision.
  const lead=motion.multiplyScalar(.32).clampLength(0,.116);
  const width=1-slope*p.z,depth=smoothstep(width,.16,.48)*(1-smoothstep(width,1.62,2.45));
  const radius=c.part.radius*.84;
  const distance=Math.hypot(p.x,p.y);
  const strength=depth*(1-smoothstep(distance,3,4.48));
  // Counter a very close subject's perspective only if the two
  // subjects are also spreading apart. A fly-by stays a fly-by.
  const pull=smoothstep(distance,1.32,2.8)*smoothstep(p.z,1.75,3.05);
  const center=p.clone().multiplyScalar((.86-.17*light)/(1+Math.max(.5,width))).add(lead);
  return {x:center.x,y:center.y,strength,light,pull,
    extent(cx,cy,half,top,lens){
      const edge=Math.max(.3,1-slope*lens*(p.z+radius*.6));
      return Math.max((Math.abs(p.x-cx)+radius)/(.89*half),
        (Math.abs(p.y-cy)+radius)/(.83*top))/edge;
    }};
}

export function followThrow(camera,seq,pose,fruit,tick,hz,baseZoom,u,slope){
  const strokes=seq.world.interaction.strokes;
  if(!u||!strokes.length)return;
  const origin=fruit.position.clone().applyQuaternion(pose.q);
  const half=camera.right/baseZoom,top=camera.top/baseZoom;
  const tail=[];
  for(let i=strokes.length-1;i>=0;i--){
    const s=strokes[i];
    if(tick-s.tick>=hz*3.48)break;
    if(s.tick<tick)tail.push(s);
  }
  let focus,lensScale=1;
  for(const stroke of tail.reverse()){
    const age=(tick-stroke.tick)/hz;
    // Do not revive an old pan if gravity is toggled back mid-fade.
    const stop=seq.field.changes.find(e=>e.g>0&&e.tick>=stroke.tick&&e.tick<=tick);
    const free=stop?Math.min(u,1-smoothstep((tick-stop.tick)/hz,0,.33)):u;
    if(!free)continue;
    const path=subject(seq,stroke,tick);
    let x=0,y=0,size=1,weight=0,light=0,pull=0;
    const views=[];
    for(let j=0;j<path.length;j++){
      const {key,tick:at}=path[j],dt=(tick-at)/hz;
      const view=look(seq,key,tick,hz,fruit,pose.q,slope);
      if(!view)continue;
      const take=j?smoothstep(dt,0,.29)*.95:1;
      x=lerp(x,view.x,take);y=lerp(y,view.y,take);
      weight=lerp(weight,view.strength,take);
      light=lerp(light,view.light,take);
      pull=lerp(pull,view.pull,take);
      const next=path[j+1];
      const fade=next?1-smoothstep((tick-next.tick)/hz,.09,.42):1;
      views.push({view,amount:take*fade*view.strength});
    }
    const focusWeight=free*(1-smoothstep(age,2.08,3.48))*weight;
    const blend=focusWeight*smoothstep(age,0,.21);
    if(!blend)continue;
    // Composition is a two-subject shot. Preserve the fruit for the
    // next tap, including when the second object is leaving the lens.
    lensScale=lerp(lensScale,1-.235*pull,blend);
    x=clamp(x,-.36*half,.36*half);y=clamp(y,-.32*top,.46*top);
    // Allow for the offset of the stand in the frame. Leave a little
    // breathing room below the candy foot and above a departing plate.
    size=Math.max(size,(1.08+Math.abs(y-pose.p.y))/(top*.735));
    for(const {view,amount} of views){
      const need=view.extent(x-pose.p.x,y-pose.p.y,half,top,lensScale);
      size=Math.max(size,lerp(1,need,amount));
    }
    const z=baseZoom/clamp(1+(size-1)*(1-.16*light),1,1.44);
    camera.position.x=lerp(camera.position.x,origin.x+x,blend);
    camera.position.y=lerp(camera.position.y,origin.y+y,blend);
    // Pick up the direction immediately. Give the change of scale a
    // little more time when a flick coincides with a field change.
    camera.zoom=lerp(camera.zoom,z,focusWeight*smoothstep(age,0,.33));
    focus={source:stroke.source,target:path.at(-1).key,since:stroke.tick,blend,lensScale,light};
  }
  return focus;
}
