import * as T from 'three/webgpu';
import {gravity,hz} from './dynamics.js';
import {placeGrain as ballistic} from './grains.js';
import {supportAt} from './landing-plane.js';
import {stageAt,pullAt,fallVelocity,liftVelocity} from './stage.js';
import {joinFlow} from './flow.js';
import {influence,enterOrbit,coastOrbit,leaveOrbit,engagement,correct,steer,unfold,releaseDelay,towing,circulate} from './orbits.js';

const V=T.Vector3,up=new V(),temp=new T.Quaternion();
// A fine flake keeps its launch, recoil and spin. Sample only the translation
// of its centre at 30 Hz once the initial spray is over. No extra colliders.
const grainStep=hz/30;
function freePath(g,c,start,field,floor){
  const sample=k=>{
    ballistic(g,k/hz,floor,field,stageAt(field,k));
    return g.m.center.clone().applyQuaternion(g.mesh.quaternion).add(g.mesh.position);
  };
  const before=sample(start-grainStep),p=sample(start);
  const v=p.clone().sub(before).multiplyScalar(30);
  const seed=c.slot+1+Math.round(10007*g.kick.x);
  return {c,start,seed,p,v,path:[p.clone()],sweep:0};
}
const local=new V(),flow=new V(),speed=new V(),massOffset=new V();
export function placeGrain(g,seconds,floor,field,stage){
  const c=g.parent.chip;
  const tick=seconds*hz;
  const lift=field?.root&&!g.primary&&field.orbits.find((s,i)=>s.active&&
    Math.max(s.tick,c.frame+releaseDelay*hz)<(field.orbits[i+1]?.tick??Infinity));
  const start=lift?Math.ceil(Math.max(lift.tick,c.frame+hz*releaseDelay)/grainStep)*grainStep:Infinity;
  if(tick<start)return ballistic(g,seconds,floor,field,stage);
  if(g.free?.c!==c||g.free.start!==start)g.free=freePath(g,c,start,field,floor);
  ballistic(g,seconds,floor,field,stage);
  const a=g.free,{p,v,path}=a,root=field.root;
  const index=(tick-start)/grainStep,dt=1/30;
  // Derive the next increment from the previous root, so a seek samples
  // exactly the same path regardless of the monitor refresh rate.
  while(path.length<=Math.ceil(index)){
    const k=start+(path.length-1)*grainStep;
    const s=field.stages.findLast(t=>t.tick<=k);
    const fieldMode=field.orbits.findLast(t=>t.tick<=k);
    if(s.interrupted&&k-s.tick<grainStep&&c.frame<=s.landingTick)
      liftVelocity(v,s.interrupted);
    let reach=0;
    if(!s.solid&&fieldMode?.active){
      const anchor=root[k].p;
      local.subVectors(p,anchor);
      flow.subVectors(anchor,root[k-grainStep].p).multiplyScalar(30);
      speed.subVectors(v,flow);
      const response=root[k].wake?towing(root[k].wake,local,g.part.radius,v,flow,speed):1;
      reach=response*influence(local,speed);
    }
    if(reach){
      const o=a.orbit??=enterOrbit(a,a.seed,g.part.radius,local,speed,fieldMode.tick/hz);
      if(k===start&&c.batch.flow&&c.batch.epoch>=fieldMode.tick)
        joinFlow(o,c.batch.flow,local,speed,k/hz);
      while(a.sweep<field.sweeps.length&&field.sweeps[a.sweep].tick<=k){
        const event=field.sweeps[a.sweep++];
        if(reach>.12&&event.tick>=Math.max(c.frame,fieldMode.tick))steer(o,local,event.s,event.tick/hz);
      }
      unfold(o,k/hz);
      const gain=reach*engagement(o,(k-c.frame)/hz,(k-fieldMode.tick)/hz);
      const settled=circulate(o,local,speed,dt,gain);
      v.add(correct(o,local,speed,dt,gain,0,speed,1,settled));
    }else if(!s.solid){
      if(fieldMode?.active)leaveOrbit(a);
      else if(a.orbit)coastOrbit(a,k/hz);
    }
    if(!s.solid){
      const fall=fallVelocity(s,k,hz,flow);
      p.addScaledVector(v,dt);
      if(fall)v.sub(fall);
      v.multiplyScalar(Math.exp(-.11*(1-reach)*dt));
      if(fall)v.addScaledVector(fall,Math.exp(-.018*dt));
    }else{
      a.orbit=a.lastOrbit=null;
      a.outside=false;a.exitAxis=null;
      v.y-=gravity*pullAt(s,k)*dt;
      p.addScaledVector(v,dt);
      const level=supportAt(s,k+grainStep);
      if(p.y<level){p.y=level;v.setScalar(0);}
    }
    path.push(p.clone());
  }
  const i=Math.floor(index),{position,quaternion}=g.mesh;
  massOffset.copy(g.m.center).applyQuaternion(quaternion);
  position.copy(path[i]).lerp(path[i+1]??path[i],index-i).sub(massOffset);
  const surface=stage?.supportY??stage?.level;
  if(stage?.solid&&position.y+massOffset.y<surface+g.part.radius*2){
    up.set(0,1,0).applyQuaternion(temp.copy(quaternion).invert());
    const pts=g.mesh.geometry.attributes.position.array;
    let low=Infinity;
    for(let i=0;i<pts.length;i+=3)low=Math.min(low,pts[i]*up.x+pts[i+1]*up.y+pts[i+2]*up.z);
    position.y=Math.max(position.y,surface-low);
  }
}
