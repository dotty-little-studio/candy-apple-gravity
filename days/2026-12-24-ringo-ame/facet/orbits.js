import {Vector3 as V,Quaternion,MathUtils} from 'three/webgpu';
import {mulberry32} from '../../../shared/random.js';
import {spacing} from './spacing.js';
import {joinFlow} from './flow.js';

const {smoothstep,clamp}=MathUtils;
// Time and distance are in simulation seconds and fruit radii. The period
// runs from ~8 to ~16 seconds. No part of this field acts on bonded sugar.
export const mu=1.94;
export const releaseDelay=.46;
// The field belongs to the moving fruit, not to the screen. Units are
// apple radii. In the fringe a fast departure has less time to turn.
export const innerReach=2.68,outerReach=4.36;
export function influence(p,v){
  const r=p.length();
  if(r<=innerReach)return 1;
  if(r>=outerReach)return 0;
  const out=Math.max(0,p.dot(v)/r);
  const edge=smoothstep(r,innerReach,outerReach);
  return (1-edge)**1.45*(1-smoothstep(out,.12,1.48)*smoothstep(edge,0,.61)*.94);
}
// More of the shell in flight needs more air between large curved plates.
// The camera uses this same continuous envelope after separation.
export const expansion=n=>1+.15*smoothstep(n,53,144);
const radial=new V(),relative=new V(),along=new V(),normal=new V(),toward=new V();
const delta=new V(),pos=new V(),vel=new V(),center=new V(),drift=new V();
const carryPlane=new Quaternion();

export function capture(key,size,p,v){
  // Never consume the random stream used to cut, launch or spin a plate.
  const rand=mulberry32(Math.imul(key+17,0x9e3779b1)>>>0);
  const R=Math.max(1.24+size,1.44+.60*rand()+.35*smoothstep(size,.05,.34));
  const u=p.clone().normalize();
  const axis=new V().crossVectors(u,v);
  const bias=new V(rand()-.5,rand()-.5,rand()-.5).normalize();
  if(axis.lengthSq()<.001)axis.crossVectors(u,bias);
  if(axis.lengthSq()<1e-8)axis.set(0,1,0);
  // Preserve the component of the break along the skin. A nearly radial
  // release has no preferred plane, so fan these orbits out most.
  const spread=2.65-1.41*smoothstep(axis.length(),.14,1.04);
  axis.normalize().applyAxisAngle(u,(rand()-.5)*2*spread);
  const width=.115+.238*rand();
  // An eccentricity vector points at the closest approach. Each chip
  // inherits a different phase, with the sign of its initial radial speed.
  const phase=(.18+.75*rand())*Math.PI*(u.dot(v)>0?-1:1);
  const peri=u.projectOnPlane(axis).normalize().applyAxisAngle(axis,phase);
  const clearance=1.085+size*.92;
  const e=Math.min(.063+.165*rand(),Math.max(.02,1-clearance/R));
  return {R,axis,bias,width,sweep:0,peri,e,clearance,plane:axis.clone()};
}

// Remember the tangent during a brief coast. This is only a direction
// and a preferred radius. A free piece keeps its real position and speed.
export function coastOrbit(item,time){
  restoreSpin(item);
  if(item.orbit)item.lastOrbit={time,orbit:item.orbit};
  item.orbit=null;
}

export function leaveOrbit(item){
  restoreSpin(item);
  if(item.orbit)item.exitAxis=item.orbit.axis.clone();
  item.outside=true;
  item.orbit=item.lastOrbit=null;
}

export function enterOrbit(item,key,size,p,v,start){
  const o=capture(key,size,p,v),memory=item.lastOrbit;
  item.lastOrbit=null;
  if(item.outside){
    // On a real crossing let the incoming angular momentum choose the
    // new plane. Use the previous sense of rotation for a radial return.
    const h=normal.crossVectors(p,v);
    if(h.lengthSq()>.018)o.axis.copy(h).normalize();
    else if(item.exitAxis)o.axis.copy(item.exitAxis);
    item.outside=false;item.exitAxis=null;
    return o;
  }
  if(!memory)return o;
  const old=memory.orbit,coast=start-memory.time;
  const turn=normal.crossVectors(p,v);
  const weight=(1-smoothstep(coast,1.15,3.1))*(1-smoothstep(p.length(),2.95,outerReach))*
    smoothstep(turn.normalize().dot(old.axis),-.3,.63);
  if(weight>0){
    o.axis.lerp(old.axis,weight).normalize();
    o.R=MathUtils.lerp(o.R,old.R,weight);
    o.e=MathUtils.lerp(o.e,old.e,weight);
    if(weight>.5){
      o.peri.copy(old.peri);o.plane.copy(old.plane);
    }
    o.sweep=old.sweep*weight;
    o.band=old.band;
  }
  return o;
}

// Leave a new fracture alone. Already airborne sheets can curve sooner,
// with a staggered start so an entire fallen pile doesn't rise at once.
export function engagement(o,age,elapsed){
  const delay=.03+.16*(1+o.bias.x);
  return smoothstep(age,releaseDelay,1.1)*smoothstep(elapsed,delay,.77+delay);
}

// A stroke rotates each preferred plane by a fraction of its remaining
// error. This gives successive passes an effect even after a long pause.
export function gather(o,p,s){
  o.travel=0;
  o.counter=0;
  o.fired=undefined;
  o.encounter=null;
  o.departure=null;
  o.room=0;
  o.band=s.axis;
  const dist=p.distanceTo(s.point);
  const near=1-smoothstep(dist,.26,2.48);
  const amount=s.angle*(.245+.63*near);
  const target=toward.copy(s.axis).addScaledVector(o.bias,o.width).normalize();
  const theta=o.axis.angleTo(target);
  normal.crossVectors(o.axis,target);
  if(normal.lengthSq()<1e-12)normal.crossVectors(o.axis,o.bias);
  o.axis.applyAxisAngle(normal.normalize(),theta*(-Math.expm1(-amount))).normalize();
  o.sweep+=amount;
}

// A transverse flick tips the orbit about its current radius. The leading
// sheet takes the direction of the finger. Nearby paths open at different
// rates. A stroke along the belt passes through without dispersing it.
export function steer(o,p,s,time,leader=false){
  if(!s.dir){gather(o,p,s);o.lastArc=time;return;}
  // The contact solver has already rotated the leading orbit. A remote
  // swipe cannot sweep the other side of the field.
  if((leader&&s.power!=null)||s.counter||s.point.lengthSq()>=outerReach**2)return;
  const u=p.clone().normalize();
  const cross=o.axis.dot(s.dir);
  const across=smoothstep(Math.abs(cross),.15,.84);
  const speed=smoothstep(s.strength,.06,.88);
  const edge=u.dot(toward.copy(s.point).normalize());
  // Shards already crossing the poles shouldn't keep following every
  // later neighbour. They can still be picked and redirected directly.
  const inBand=o.band?smoothstep(Math.abs(o.axis.dot(o.band)),.58,.94):0;
  const near=leader?1:inBand*smoothstep(edge,.80-.30*speed,.948);
  if(!near||!speed||(!leader&&(!across||o.sweep<.12)))return;
  const strength=leader?Math.sqrt(speed)*Math.abs(cross):speed*across*near;
  if(strength<.012)return;
  o.travel=0;
  // Preserve the tilt after the flick. Pieces on the outer edge of the
  // stroke can resume motion on the other side of the original plane.
  const sign=Math.sign(cross)*(leader||edge>.94||o.bias.y>-.31?1:-1);
  const angle=sign*strength*(leader?1.44:1.12+.60*o.bias.z);
  const axis=o.axis.clone().applyAxisAngle(u,angle).normalize();
  if(leader){
    o.axis.copy(axis);
    o.departure=null;
  }else{
    o.departure={axis,from:o.axis.clone(),at:time+.035+.42*(1-near),span:.43+.27*(1+o.bias.x)};
  }
}

export function unfold(o,time){
  const d=o.departure;
  if(!d||time<=d.at)return;
  const amount=smoothstep(time-d.at,0,d.span);
  o.axis.lerpVectors(d.from,d.axis,amount).normalize();
  if(amount>=1)o.departure=null;
}

// Once the hand has let a piece travel freely, let its closest approach
// shift a little from lap to lap. Advance with the actual swept angle,
// so stopped, departing and overtaking plates never share a phase clock.
const arcNormal=new V();
export function circulate(o,p,v,dt,gain){
  const da=arcNormal.crossVectors(p,v).dot(o.axis)*dt/Math.max(.5,p.lengthSq());
  o.travel=(o.travel??0)+Math.max(0,da)*gain;
  const settled=smoothstep(o.travel,Math.PI,2*Math.PI)*gain;
  if(settled)o.peri.applyAxisAngle(o.plane,da*settled*.104/(o.R*o.R));
  return settled;
}

function restoreSpin(c){
  if(c.orbitDamping==null)return;
  c.body.setAngularDamping(c.profile.spinAir);
  c.orbitDamping=null;
}

// A slowly turning, broad plate keeps its residual rotation. Fast edge
// tumbles still feel full air drag. No minimum spin or driving torque.
function retainSpin(c,settled){
  if(!settled||!c.profile?.large){restoreSpin(c);return;}
  const w=c.body.angvel();
  const gentle=1-smoothstep(w.x*w.x+w.y*w.y+w.z*w.z,.52,3.8);
  const rate=c.profile.spinAir*(1-.89*gentle*settled*c.profile.large);
  if(Math.abs(rate-(c.orbitDamping??c.profile.spinAir))>.002){
    c.body.setAngularDamping(rate);
    c.orbitDamping=rate;
  }
}

// Carry the direction of periapsis along when the finger tips the plane.
// Use a focus-centred ellipse: r = l/(1 + e cos f), vT = h/r. Drive
// deviations from its radial and transverse velocities with finite forces.
// The body still receives every collision; no phase or position is set.
export function correct(o,p,v,dt,gain,air=0,worldVelocity=v,space=1,settled=0,coast=0){
  const r=Math.max(.01,p.length());
  radial.copy(p).divideScalar(r);
  const outward=v.dot(radial);
  relative.copy(v).addScaledVector(radial,-outward);
  along.crossVectors(o.axis,radial);
  if(along.lengthSq()<1e-6)along.crossVectors(o.bias,radial);
  along.normalize();
  if(o.plane&&!o.plane.equals(o.axis)){
    o.peri.applyQuaternion(carryPlane.setFromUnitVectors(o.plane,o.axis));
    o.plane.copy(o.axis);
  }
  const a=o.R*space,field=mu*space**3;
  const e=clamp(o.e??0,0,Math.max(0,Math.min(1-(o.clearance??1)/a,2.83*space/a-1)));
  const l=a*(1-e*e);
  const radius=e?l/(1+e*o.peri.dot(radial)):a;
  const flow=e?-Math.sqrt(field/l)*e*o.peri.dot(along):0;
  // At most a small adjustment to orbital speed. Never assign angles
  // or change the plane, size, or angular velocity of a glass plate.
  const gap=o.travel>.88&&!o.encounter&&!o.departure&&!o.scatter?(o.room??0):0;
  along.multiplyScalar(Math.sqrt(field*l)/Math.max(.88,r)*(1+.14*gap));
  const height=radial.dot(o.axis);
  normal.copy(o.axis).addScaledVector(radial,-height);
  along.addScaledVector(normal,-1.23*height*r);
  const pull=clamp(((radius-r)*4.25+3.65*(flow-outward))*(1-coast)-field/(r*r),-12,10);
  return delta.subVectors(along,relative).multiplyScalar((3.9-1.26*settled)*(1-coast))
    .addScaledVector(radial,pull).addScaledVector(worldVelocity,air)
    .clampLength(0,13).multiplyScalar(dt*gain);
}

// A grab is a series of position targets. Sampling the motor's instantaneous
// velocity would give every shard the start-of-step spike of that motor.
// Measure *travel* in two windows of the recorded path, shared by the
// rigid plates and the 30 Hz free flakes. The focus itself never lags.
export function towSample(root,k,hz,last){
  const age=(k-last)/hz;
  if(age>=.84)return;
  const mean=seconds=>{
    const from=Math.max(0,k-Math.round(seconds*hz));
    return root[k].p.clone().sub(root[from].p).multiplyScalar(hz/Math.max(1,k-from));
  };
  const short=mean(.10),long=mean(.45);
  const rush=smoothstep(short.length(),1.14,5.65);
  return {short,long,rush,blend:1-smoothstep(age,.44,.84)};
}

// A distant plate gets less of the source's motion and keeps more of
// its own. Let the actual separation and outward speed decide escape.
const trail=new V();
export function towing(wake,p,size,v,source,speed){
  const distance=smoothstep(p.length(),1.28,3.33);
  const lag=.14+.56*distance+.24*smoothstep(size,.04,.36);
  const share=.90-.46*lag;
  trail.lerpVectors(wake.short,wake.long,lag).clampLength(0,2.12).multiplyScalar(share);
  trail.lerp(source,1-wake.blend);
  speed.subVectors(v,trail);
  return 1-wake.rush*(.45+.43*distance)*wake.blend;
}

// Integrate only free Rapier bodies, using the moving apple as origin.
// Sampling steering at 60 Hz leaves the 360/120 Hz collision clock intact.
export function orbitStep(active,fruit,frame,start,hz,sweeps,fall,wake){
  const sample=frame%(hz/60)===0;
  if(!sample&&!sweeps)return;
  const space=expansion(active.length);
  center.copy(fruit.translation());drift.copy(fruit.linvel());
  if(frame%(hz/10)===0)spacing(active,center,frame,hz);
  for(const c of active){
    const age=(frame-c.frame)/hz;
    if(age<releaseDelay&&!sweeps)continue;
    const body=c.body;
    pos.copy(body.translation()).sub(center);
    vel.copy(body.linvel());
    const speed=relative.copy(vel).sub(drift);
    const response=wake?towing(wake,pos,c.part.radius,vel,drift,speed):1;
    const reach=influence(pos,speed);
    if(!reach){leaveOrbit(c);continue;}
    const fresh=!c.orbit&&!c.outside&&!c.lastOrbit;
    const o=c.orbit??=enterOrbit(c,c.slot,c.part.radius,pos,speed,start/hz);
    if(fresh&&c.batch?.flow&&c.batch.epoch>=start&&age>=releaseDelay){
      const sample=joinFlow(o,c.batch.flow,pos,speed,frame/hz,space);
      if(sample)c.join={tick:frame,...sample};
    }
    if(sweeps&&reach>.12)for(const s of sweeps)steer(o,pos,s,frame/hz,c.id===s.id&&c.batch.id===s.hit);
    if(!sample||age<=releaseDelay)continue;
    unfold(o,frame/hz);
    const free=(frame-(c.touched??-Infinity))/hz;
    if(free<.34){o.travel=0;restoreSpin(c);continue;}
    const scatter=o.scatter;
    const recover=scatter?1-.79*scatter.amount*smoothstep(pos.length(),o.clearance,o.clearance+.36)*
      (1-smoothstep(frame/hz-scatter.time,.11,.57)):1;
    const gain=recover*response*reach*engagement(o,age,(frame-start)/hz)*smoothstep(free,.34,.72);
    if(fall)vel.sub(fall);
    const settled=circulate(o,pos,speed,1/60,gain);
    if(frame%(hz/10)===0)retainSpin(c,settled);
    // Reduce only the return to the fitted ellipse, retaining attraction
    // and the piece's actual speed. Restore support near the skin.
    const e=o.encounter;
    let coast=0;
    if(e){
      const age=frame/hz-e.time;
      if(age>=e.span)o.encounter=null;
      else coast=e.amount*(1-smoothstep(age,e.span*(.19+.46*e.escape),e.span))*
        smoothstep(pos.length(),o.clearance-.03,o.clearance+.31);
    }
    const dv=correct(o,pos,speed,1/60,gain,c.profile?.air??0,vel,space,settled,coast);
    body.applyImpulse(dv.multiplyScalar(c.m.mass),true);
  }
}
