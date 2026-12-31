import {MathUtils,Matrix4} from 'three/webgpu';
import {lowestPoint} from './contact.js';

const {lerp,smoothstep}=MathUtils;
const pose=new Matrix4();

// Use the very same poses as the glass passes. Individual meshes can be
// hidden by the GPU batch and a flake can replace a larger parent chip.
// Only the retreating or returning surface moves, never the glass.
export function belowReleased(items,y){
  for(const {released,mesh} of items){
    if(!released)continue;
    pose.compose(mesh.position,mesh.quaternion,mesh.scale);
    const bottom=lowestPoint(mesh.geometry,pose);
    if(bottom<y && Number.isFinite(bottom))y=bottom;
  }
  return y;
}

// A switch can arrive between two display frames. Keep the origin of the
// fall in the event, since old samples eventually leave the replay window.
export function releaseHeight(field,tick,hz){
  const p=field.root?.[tick]?.p,prior=field.root?.[tick-1]?.p;
  if(prior&&p&&prior.distanceToSquared(p)>(.02/hz)**2)return p.y;
}

// Let a rebound move across the band. Only carry the part that would
// otherwise leave the whole window behind, with no hard stop at the edge.
function beyond(x){
  const d=Math.abs(x)-.45;
  return d>0?Math.sign(x)*d*d/(d+.45):0;
}

// The table has no collider after release. Move the fading stone and
// window together in the falling frame, leaving real bodies, the next
// contact level and any deliberate movement relative to the room alone.
export function fallingRoom(field,event,tick,away,stage){
  const pan=event.from.pan;
  if(pan)stage.pan=pan;
  const i=Math.floor(tick),a=field.root?.[i]?.p,b=field.root?.[i+1]?.p??a;
  if(!a)return stage;
  const px=lerp(a.x,b.x,tick-i),y=lerp(a.y,b.y,tick-i),pz=lerp(a.z,b.z,tick-i);
  const dy=event.releaseY==null?0:Math.min(0,y-event.releaseY);
  stage.y+=dy;
  stage.home+=dy;
  // A long skewer throw can also cross the room after a stationary
  // lift. Leave the usual orbit alone and ease across the far wall.
  const h=y+field.base-stage.home;
  const follow=away*(event.releaseY==null?smoothstep(px*px+h*h+pz*pz,4.5**2,7.5**2):1);
  if(!follow)return stage;
  stage.home+=follow*beyond(h);
  const x=beyond(px),z=beyond(pz);
  if(x||z||pan)stage.pan={x:lerp(pan?.x??0,x,follow),z:lerp(pan?.z??0,z,follow)};
  return stage;
}

// Before the first strike, physics time is stopped at zero. Use the
// exhibition clock for this one reveal, including a reversal halfway in.
export function entranceFloor(){
  let start,pose;
  return {
    get pose(){return pose;},
    reset(){start=pose=undefined;},
    land(rig,now){
      pose={p:rig.position.clone(),q:rig.quaternion.clone()};
      start=now;
    },
    show(stage,now){
      if(start==null||!stage.solid)return stage;
      const u=(now-start)/.48;
      if(u>=1)return stage;
      return {...stage,y:stage.level-1.24*(1-smoothstep(u,0,.74)),
        open:1-smoothstep(u,.01,.86),light:1-smoothstep(u,.15,1)};
    },
    lift(event,now){
      if(start==null||!event)return;
      event.from=this.show(event.from,now);
      start=undefined;
    }
  };
}
