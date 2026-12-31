import {Vector3 as V,Quaternion,MathUtils} from 'three/webgpu';
import {outerReach,mu} from './orbits.js';
const {clamp,smoothstep}=MathUtils;

// A plate which has just met a crossing orbit must keep its measured
// exit velocity. Fit the next ellipse at the contact position, before
// gradually bringing steering back. Tangential loss brings the opposite
// side closer, a glancing exit tips the plane. No second collision impulse.
function refit(o,p,dv,exit,time,space){
  const change=dv.length(),r=p.length();
  if(change<.115||r>=outerReach||r<.1)return;
  const n=p.clone().divideScalar(r),oldAxis=o.axis.clone(),a=o.R;
  const radial=n.dot(exit),out=exit.clone().addScaledVector(n,-radial);
  const tangent=out.length(),pole=new V().crossVectors(n,out);
  const strength=smoothstep(change,.115,1.1);
  const direction=smoothstep(tangent,.08,.41);
  const weight=(.30+.68*Math.sqrt(strength))*direction;
  const along=new V().crossVectors(o.axis,n).normalize();
  const bounce=change>.33&&out.dot(along)<-.14&&exit.dot(along)-dv.dot(along)>.055;
  if(bounce)o.axis.copy(pole).normalize();
  else if(weight>0){
    const turn=Math.atan2(out.dot(new V().crossVectors(n,along)),Math.max(.04,out.dot(along)));
    o.axis.applyAxisAngle(n,turn*weight).normalize();
  }
  o.peri.applyQuaternion(new Quaternion().setFromUnitVectors(o.plane,o.axis));
  o.plane.copy(o.axis);
  const field=mu*space**3;
  const binding=2/r-exit.lengthSq()/field;
  const low=Math.max(o.clearance+.06,1.33);
  const target=clamp(binding>0?1/(space*binding):2.62,low,2.62);
  const amount=.13+.61*smoothstep(change,.115,.94);
  o.R=MathUtils.lerp(a,target,amount);
  const eccentric=n.clone().multiplyScalar(r*tangent*tangent/field-1)
    .addScaledVector(out,-r*radial/field).projectOnPlane(o.axis);
  eccentric.clampLength(0,.36).multiplyScalar(amount)
    .addScaledVector(o.peri,o.e*(1-amount));
  if(eccentric.lengthSq()>.000001)o.peri.copy(eccentric).normalize();
  o.e=clamp(eccentric.length(),.015,Math.min(.30,1-o.clearance/(space*o.R)));
  // Give genuinely fast outward exits a chance to cross the same finite
  // field as a flick. Crossing the boundary is still decided by motion.
  const escape=smoothstep(-binding*r,.04,.82)*smoothstep(radial,.56,1.22)*strength;
  const span=.67+1.21*Math.sqrt(strength)+1.94*escape;
  o.encounter={time,span,amount:.46+.53*Math.sqrt(strength),escape};
  o.departure=null;o.scatter=null;o.travel=0;
  return {change,turn:oldAxis.angleTo(o.axis),a,b:o.R,bounce,radial,tangent,span,escape};
}

// The contact solver already moved and spun both bodies. Retain part of
// the *measured* change of momentum in the preferred ellipse. Never push
// a second time, choose a new phase, or modify bonded pieces.
export function deflect(o,p,dv,time,exit){
  const change=dv.length();
  if(change<=.24||p.lengthSq()>=outerReach**2||p.lengthSq()<.01)return;
  const n=p.clone().normalize();
  const along=new V().crossVectors(o.axis,n);
  if(along.lengthSq()<1e-6)return;
  along.normalize();
  const pole=new V().crossVectors(n,along);
  const amount=smoothstep(change,.20,1.42);
  const lift=dv.dot(pole),forward=dv.dot(along),out=dv.dot(n);
  const oldR=o.R,oldAxis=o.axis.clone();
  const turn=clamp(Math.atan2(lift,Math.max(.42,1+forward)),-1.14,1.14)*.69*amount;
  o.axis.applyAxisAngle(n,turn).normalize();
  // At a head-on encounter even the sense of motion may change. Once
  // the solver has actually reversed the tangential velocity, keep its
  // outgoing plane. Otherwise the old target drives the two edges back
  // into each other on the next few steps.
  const bounce=exit&&change>.42&&exit.dot(along)<-.18&&exit.dot(along)-forward>.09;
  if(bounce)o.axis.crossVectors(n,exit).normalize();
  o.peri.applyQuaternion(new Quaternion().setFromUnitVectors(o.plane,o.axis));
  o.plane.copy(o.axis);
  // A tangential kick changes the opposite apsis. A radial one rotates
  // the eccentricity vector without reversing the direction of travel.
  const inner=Math.max(1.26,o.clearance);
  const advance=bounce?-exit.dot(along)-1:forward;
  o.R=clamp(o.R+.32*amount*advance,Math.min(oldR,inner+.24),2.42);
  const eccentric=o.peri.clone().multiplyScalar(o.e)
    .addScaledVector(n,.14*amount*advance).addScaledVector(along,(bounce?.17:-.17)*amount*out)
    .projectOnPlane(o.axis);
  if(eccentric.lengthSq()>1e-8)o.peri.copy(eccentric).normalize();
  o.e=clamp(eccentric.length(),.024,Math.min(.27,1-inner/o.R));
  o.departure=null;
  o.scatter={time,amount:bounce?1:amount};
  return {change,turn:oldAxis.angleTo(o.axis),a:oldR,b:o.R,bounce:!!bounce};
}

// Several convex sections can meet on the same curved edge. Accumulate
// them by pair for one solver step. In a simultaneous pile-up a plate
// inherits its net change once, under the strongest contacting pair.
export function encounters(hz,pairKey){
  const events=[],pending=new Map(),last=new Map();
  function prepare(active,tick){
    for(const c of active){
      if(!c.orbit||tick-c.frame<1.10*hz)continue;
      c.incident=c.body.linvel();
    }
  }
  function contact(a,b,impulse,tick){
    if(a===b||!a.orbit||!b.orbit||!a.incident||!b.incident||
        impulse<.045*Math.min(a.m.mass,b.m.mass))return;
    const key=pairKey(a,b);
    if(tick-last.get(key)<.16*hz)return;
    const prior=pending.get(key);
    if(prior)prior.impulse+=impulse;
    else pending.set(key,{a,b,impulse,key});
  }
  function flush(fruit,tick,space=1){
    if(!pending.size)return;
    const center=fruit.translation(),seen=new Set();
    for(const {a,b,impulse,key} of [...pending.values()].sort((x,y)=>y.impulse-x.impulse)){
      if(impulse<.19*Math.min(a.m.mass,b.m.mass))continue;
      const time=tick/hz;
      const opposed=(a.orbit.inflow||b.orbit.inflow)&&a.orbit.axis.dot(b.orbit.axis)<-.38;
      const excited=o=>time-o.fired<2||o.counter>.14&&(!o.band||o.band.dot(o.axis)<0)||
        o.encounter&&time-o.encounter.time<o.encounter.span;
      // Keep the initial peeling fan and the user's arc formation intact.
      // Carry a real impact along subsequent contacts; leave empty space alone.
      const free=o=>o.travel>Math.PI;
      const crossing=excited(a.orbit)||excited(b.orbit)||free(a.orbit)&&free(b.orbit);
      const pair=[a,b].map(c=>{
        const before=new V().copy(c.incident),after=new V().copy(c.body.linvel());
        const p=new V().copy(c.body.translation()).sub(center);
        const exit=crossing||opposed?after.clone().sub(fruit.linvel()):null;
        const dv=after.clone().sub(before);
        const result=!seen.has(c)&&(crossing?refit(c.orbit,p,dv,exit,time,space)
          :deflect(c.orbit,p,dv,time,exit));
        if(result)seen.add(c);
        return {hit:c.batch.id,id:c.id,r:c.part.radius,before:before.toArray(),after:after.toArray(),
          spin:new V().copy(c.body.angvel()).toArray(),...result};
      });
      if(!pair.some(c=>c.change))continue;
      last.set(key,tick);
      events.push({tick,pair,impulse});
    }
    pending.clear();
  }
  return {prepare,contact,flush,events};
}
