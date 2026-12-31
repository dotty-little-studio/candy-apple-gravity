import {MathUtils,Vector3,Quaternion} from 'three/webgpu';

const {clamp,smoothstep}=MathUtils;
const mm=38;
// The outer vertices alternate with the matching apple-side vertices.
// Estimate the bow across the actual sheet rather than using its bounding
// sphere for rolling resistance. These are tunable contact coefficients.
export function sheetContact(part){
  const g=part.geometry,{position,filmMM}=g.attributes;
  const a=new Vector3(),b=new Vector3();
  let lo=Infinity,hi=-Infinity,thickness=0,count=0;
  for(let k=0;k<g.groups[0].count;k++){
    const i=g.index.getX(k)&~1;
    a.fromBufferAttribute(position,i);
    b.fromBufferAttribute(position,i+1);
    const d=a.lerp(b,.5).dot(part.normal)*mm;
    lo=Math.min(lo,d);hi=Math.max(hi,d);
    thickness+=filmMM.getX(i);count++;
  }
  thickness/=count;
  const bow=clamp((hi-lo)/Math.max(.25,thickness),0,2);
  const curved=smoothstep(bow,.14,1.7);
  const thin=1-smoothstep(thickness,.3,1.5);
  const fine=part.kind==='dust'||part.kind==='grit';
  return {thickness,bow,friction:(fine?.72:.64)+thin*.08-.1*curved,
    bounce:part.kind==='dust'?.06:fine?.19:.31+.068*curved-.046*thin,
    roll:14+6*thin-9*curved};
}

// A downward edge touching the table is not yet a stationary flake.
// Keep all bodies dynamic. Only remove the solver's subpixel chatter
// after a quiet interval on the support. Rapier wakes them on impact.
export function settle(c,r,gap,frame,hz,coarse){
  const onTable=c.touching&&gap<.09/mm,body=c.body;
  const v=body.linvel(),w=body.angvel();
  const speed=Math.hypot(v.x,v.y,v.z)*mm,spin=Math.hypot(w.x,w.y,w.z);
  const age=frame-(c.disturbed??c.landing??c.piled);
  // A long curved edge can rock between separate points on the marble.
  // Dissipate rolling energy after the first bounce, even when the COM
  // speed at the bottom of that swing exceeds a small chip's threshold.
  const rolling=c.part.meridian&&age>hz*.18&&gap*mm<.3&&speed<100&&spin<6;
  const seated=age>hz*.095&&(c.touching&&gap*mm<.28||c.supportTick===frame);
  const slow=!!rolling||onTable&&(speed<22&&spin<4)||seated&&speed<38&&spin<5;
  // On a thin edge the contact solver can reverse the rotation on every
  // substep. Instantaneous angular speed never drops to the sleep limit.
  // Test the net motion of the centre and rim over a supported interval.
  const table=(c.touching&&gap*mm<.32)||(gap<=0&&c.landing!=null&&speed<35&&spin<1);
  if((table||c.supportTick===frame)&&age>hz*(coarse?.065:.112)){
    const a=c.watch,p=body.translation();
    if(!a){
      c.watch={frame,last:frame,p:new Vector3().copy(p),q:r.q.clone(),
        mean:new Vector3().copy(p),turn:r.q.clone()};
    }else{
      // Average only the sleep test. The positions used to draw a bounce
      // or to collide with the next piece always come from the solver.
      const w=1-Math.exp((a.last-frame)/(.025*hz));
      a.mean.lerp(p,w);a.turn.slerp(r.q,w);a.last=frame;
      if(a.p.distanceTo(a.mean)*mm>.65||a.q.angleTo(a.turn)*c.part.radius*mm>1.16){
        a.p.copy(a.mean);a.q.copy(a.turn);a.frame=frame;
      }else if(frame-a.frame>=.075*hz&&speed<78&&spin*c.part.radius*mm<86){
        const base=table?null:c.bearer;
        c.rest={frame,p,q:body.rotation(),base,seat:base?.track.at(-1)};
        body.sleep();c.quiet=c.watch=null;return;
      }
    }
  }else if(c.watch&&frame-c.watch.last>.022*hz)c.watch=null;
  if(slow!==c.braking){
    body.setAngularDamping(c.drag+(slow?c.part.meridian?21:c.surface.roll:0));
    body.setLinearDamping(c.air+(slow?9:0));
    c.braking=slow;
  }
  if(!slow||speed>5||spin>.65){c.quiet=null;return;}
  if(!c.quiet||c.quiet.p.distanceTo(r.p)*mm>.065||c.quiet.q.angleTo(r.q)>.023){
    c.quiet={p:r.p,q:r.q,frame};
  }else if(frame-c.quiet.frame>=Math.round(.14*hz)){
    body.sleep();c.quiet=null;
  }
}

// The rim of a curved shard may rest on its neighbour without ever
// touching the marble. Only upward-facing contacts can carry a load.
function closest(a,b,links,gap){
  if(!links)return a.collider.contactCollider(b.collider,gap);
  let best;
  for(const [ca,cb] of links.values()){
    const hit=ca.contactCollider(cb,gap);
    if(hit&&(!best||hit.distance<best.distance))best=hit;
  }
  return best;
}
// The convex proxy may still report contact with the marble after a
// neighbour has propped the visible edge up. Keep checking its support.
export function bear(a,b,tick,links,hz){
  // Wait through the initial bounce before reclassifying a lingering
  // touch. A transient gap during a bounce is not stable support.
  const seated=c=>c.rest||c.touching&&(c.track.at(-1)?.near||
    tick-(c.disturbed??c.landing)<.24*hz);
  if(seated(a)&&seated(b))return;
  const hit=closest(a,b,links,.14/mm);
  if(!hit||Math.abs(hit.normal1.y)<.48)return;
  const top=hit.normal1.y<0?a:b,base=top===a?b:a;
  if(seated(top)||!base.touching&&!base.rest&&!(base.supportTick>=tick-3))return;
  top.supportTick=tick;top.bearer=base;top.piled??=tick;
}

export function disturb(chip,tick){
  if(chip.rest){chip.rest=null;chip.body.wakeUp();}
  chip.disturbed=tick;
  chip.watch=chip.quiet=null;
}

// At the edge of a pile the convex proxy can alternate between two tips.
// Blend only this last, supported part of a landing. An incoming hit,
// free flight, and the first bounce keep the solver's full response.
// Filtering the displayed pose must never feed a force back into Rapier.
export function seatEdge(c,frame,hz,level,support,stride){
  const since=c.disturbed??c.landing??c.piled;
  if(since==null||frame-since<hz*.105)return;
  const track=c.track,r=track.at(-1),prev=track.at(-2);
  if(!prev||prev===r||c.rest||!(c.touching||c.supportTick>=frame-2))return;
  const travel=r.p.distanceToSquared(prev.p)*mm**2;
  if(travel>2.8**2||Math.abs(r.q.dot(prev.q))<.971)return;
  // Keep horizontal slip and yaw. Slow the correction along the support
  // normal when an edge contact disappears for just one substep.
  const y=r.p.y,alpha=1-Math.exp(-stride/(hz*.014));
  if(!r.stack&&!prev.stack&&Math.abs(y-prev.p.y)*mm<.01)return;
  const q=prev.q.clone().slerp(r.q,alpha).normalize();
  const p=r.p.clone();
  p.y=Math.max(level-support(c,q),prev.p.y+alpha*(y-prev.p.y));
  track[track.length-1]={p,q,near:r.near,stack:r.stack};
}

// A support load is also reported as a contact force. Require motion on
// the incoming side before letting an impulse propagate through a pile.
// Inherit its original time so a pair cannot keep refreshing each other.
export function transfer(c,other,impulse,frame,hz,stride){
  const supported=c.disturbed??c.landing??c.piled;
  if(supported==null||frame-supported<hz*.10||other.rest||impulse*mm<c.m.mass*9)return;
  const incident=other.disturbed??other.landing??other.piled;
  if(incident!=null){
    const r=other.track.at(-1),a=other.track.at(-1-stride);
    if(a&&r.p.distanceToSquared(a.p)<(12*stride/(mm*hz))**2)return;
    if(frame-incident>hz*.09){
      // A long slide can still knock into a new shard. Test sustained
      // horizontal travel, ignoring jumps in the vertical support offset.
      const prev=other.track.at(-1-Math.round(hz*.06));
      if(!prev||Math.hypot(prev.p.x-r.p.x,prev.p.z-r.p.z)*mm<3.6)return;
    }
  }
  disturb(c,incident!=null&&frame-incident<=hz*.09?incident:frame+stride);
}

// Inspect the *preceding* 120 ms of the recorded trajectory, including
// all intermediate positions. A resting flag alone misses a wake event.
export function priorRest(c,hz){
  const n=Math.ceil(hz*.12),track=c.track,last=track.at(-1);
  if(c.landing==null||track.length+c.frame-1-c.landing<n||!last?.near)return false;
  for(let k=track.length-1-n;k<track.length;k++){
    const a=track[k];
    if(!a.near||a.p.distanceToSquared(last.p)>(.09/mm)**2||a.q.angleTo(last.q)>.035)return false;
  }
  return true;
}

// A broad plate can bear on a crumb thirty times lighter. Soft contact
// constraints alone let it settle through that crumb. On resting stacks,
// solve the residual on the sampled poses, like the table clearance fix.
// Feeding that tilt back into a soft constraint adds energy on every step.
export function supportStack(a,b,frame,hz,floor,support,links){
  if(a.landing==null||b.landing==null||frame-Math.max(a.landing,b.landing)<hz*.07)return;
  if(Math.abs(a.body.linvel().y-b.body.linvel().y)>.7)return;
  const hit=closest(a,b,links,0);
  if(!hit||hit.distance>-.025/mm||Math.abs(hit.normal1.y)<.75)return;
  const above=hit.normal1.y<0?a:b;
  if(above.rest&&above.rest.frame<frame)return;
  const below=above===a?b:a,point=above===a?hit.point1:hit.point2;
  const at=new Vector3().copy(point);
  const r=above.track.at(-1),p=r.p.clone(),q=r.q.clone().normalize();
  const dy=below.track.at(-1).p.y-below.body.translation().y-(p.y-above.body.translation().y);
  const rise=(-hit.distance+.045/mm)/Math.abs(hit.normal1.y)+dy;
  if(rise<=0)return;
  const opposite=p.clone().sub(at).setY(0).normalize();
  // The maximizing point is unchanged by translation. Rotate the
  // direction once into the shard's local frame instead of rotating
  // every vertex in the pile for each persistent contact.
  const d=opposite.setY(-5).applyQuaternion(q.clone().invert());
  const vertices=above.part.geometry.attributes.position.array;
  const end=above.part.supportFloats??vertices.length;
  let best=-Infinity,winner=0;
  for(let i=0;i<end;i+=3){
    const score=vertices[i]*d.x+vertices[i+1]*d.y+vertices[i+2]*d.z;
    if(score>best){best=score;winner=i;}
  }
  const pivot=new Vector3().fromArray(vertices,winner).sub(above.m.center).applyQuaternion(q).add(p);
  const arm=at.sub(pivot).setY(0),span=arm.length();
  if(span>.09){
    const axis=arm.cross(new Vector3(0,1,0)).normalize();
    const angle=Math.min(.095,rise/span);
    const rot=new Quaternion().setFromAxisAngle(axis,angle);
    p.sub(pivot).applyQuaternion(rot).add(pivot);
    q.premultiply(rot);
    p.y+=rise-span*Math.sin(angle);
  }else p.y+=rise;
  p.y=Math.max(p.y,floor-support(above,q));
  // Sleeping poses may be shared with earlier ticks. Never mutate them.
  above.track[above.track.length-1]={p,q,near:r.near,stack:true};
}
