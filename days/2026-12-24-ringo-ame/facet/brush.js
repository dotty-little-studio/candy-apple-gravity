import {motion,slide,touchShard} from './finger.js';
import {Vector3 as V} from 'three/webgpu';

// A short, time-stamped brush in CSS pixels. This is also used for
// taking repeatable light studies. All contacts remain solver decisions.
export function brush(seq,tick,p,dx,dy,n=4){
  const sample=(x,y,k)=>({clientX:x,clientY:y,timeStamp:k*1000/60});
  const gesture=touchShard(p,sample(0,0,0));
  for(let k=1;k<=n;k++){
    slide(gesture,sample(dx*k/n,dy*k/n,k));
    // The first move restarts the clock of the paused view.
    if(k===1)continue;
    seq.finger(tick,tick+6,motion(gesture));tick+=6;
  }
  seq.finger(tick,tick,motion(gesture,sample(dx,dy,n+.3)));
  return tick;
}

// Contact on the left plate measured at (229,545) in the 900 px study.
// Store the fingertip in material space so any viewport can replay it.
// No pose, collision, outgoing spin or light position is keyed.
export function exampleBrush(seq,rig,tick){
  const id=14,hit=1;
  const chip=seq.history[0].chips.find(c=>c.id===id);
  if(!chip||chip.fine||chip.frame>tick)return false;
  seq.advance(tick);
  const body=chip.track[tick-chip.frame];
  const local=new V(.020471139085976642,-.0031460521653801643,.02611416150700796);
  const at=local.clone().applyQuaternion(body.q).add(body.p);
  const forward=new V(-.3908113809296867,-.39772781837324067,-.8301078526480121);
  const p={id,hit,at,local,forward,inv:rig.quaternion.clone().invert(),
    scale:.003968591167560259,diameter:370.7181702063383};
  const release=brush(seq,tick,p,25,-48,4);
  seq.advance(release+1);
  return true;
}
