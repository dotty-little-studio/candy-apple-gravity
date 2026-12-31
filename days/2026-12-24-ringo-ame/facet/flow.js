import {Vector3 as V,MathUtils} from 'three/webgpu';

const {smoothstep,clamp,lerp}=MathUtils;

// Measure circulation at the cut. Use the moving glass itself, not the
// last arc gesture. A long line of crumbs cannot outweigh several plates.
// One scan per cut, before any of the new group can contribute.
export function readFlow(active,fruit,hit,tick,hz){
  if(active.length<4)return;
  const center=fruit.translation(),drift=fruit.linvel(),q=fruit.rotation();
  const site=hit.p.clone().applyQuaternion(q).normalize();
  const p=new V(),v=new V(),h=new V(),pole=new V();
  let w=0,rr=0,speed=0,count=0,stroked=0;
  for(const c of active){
    if(!c.orbit||tick-c.frame<1.1*hz||tick-c.touched<.6*hz)continue;
    p.copy(c.body.translation()).sub(center);
    const r=p.length();
    if(r<1||r>=3.2)continue;
    p.divideScalar(r);
    v.copy(c.body.linvel()).sub(drift);
    h.crossVectors(p,v);
    const tangent=h.length();
    const weight=smoothstep(tangent,.22,.72)*(1-smoothstep(tangent,1.85,3))*
      (1-smoothstep(r,2.6,3.2))*(.35+.65*smoothstep(site.dot(p),-.48,.91))*
      (.2+.8*smoothstep(c.part.radius,.025,.24));
    if(!weight)continue;
    if(weight>.12)count++;
    pole.addScaledVector(h,weight/tangent);
    w+=weight;rr+=r*weight;speed+=tangent*weight;
    if(c.orbit.band)stroked+=weight;
  }
  if(count<4||w<1)return;
  const coherence=pole.length()/w;
  const strength=smoothstep(coherence,.52,.91)*smoothstep(w,1,4);
  if(!strength)return;
  // A tap uses a default scoring direction. Only an actual stroke gets
  // to choose the sense of revolution or cross the plane intentionally.
  const hand=hit.drag||hit.flick>.08||hit.vertical;
  const stroke=hand?(hit.strokeWorld??hit.shear.clone().applyQuaternion(q)).clone().normalize():null;
  return {pole:pole.normalize(),strength,coherence,radius:rr/w,speed:speed/w,stroke,
    guided:stroked/w>.5,count};
}

// Fit the incoming plane through the current position. A transverse
// stroke keeps its inclination. For a counterflow the crossing is real:
// nothing here picks a target, teleports a chip or schedules a collision.
export function joinFlow(o,flow,p,v,time,space=1){
  const n=p.clone().normalize(),t=new V().crossVectors(flow.pole,n);
  const leverage=t.length();
  const radius=p.length();
  if(leverage<.06||radius>2.83)return;
  t.normalize();
  const up=new V().crossVectors(n,t);
  const speed=v.dot(t),out=v.dot(n);
  const along=flow.stroke?.dot(t)??0,across=flow.stroke?.dot(up)??0;
  const escape=smoothstep(out,1.12,2.8);
  const gain=flow.strength*smoothstep(leverage,.06,.5)*(1-escape)*
    (1-smoothstep(radius,2.2,2.83));
  if(gain<.035)return;
  const sense=flow.stroke?along+.28*clamp(speed,-1,1):speed/flow.speed;
  const reverse=sense<(flow.stroke?-.18:-.44);
  const sign=reverse?-1:1;
  const tilt=flow.stroke?across*smoothstep(Math.abs(across),.16,.84):0;
  const vertical=clamp(tilt*1.28+v.dot(up)*.32,-1.4,1.4);
  const incoming=up.clone().multiplyScalar(sign).applyAxisAngle(n,vertical*sign);
  const pole=flow.pole.clone().multiplyScalar(sign);
  const target=pole.clone().addScaledVector(o.bias,o.width*.84)
    .lerp(incoming,clamp(.065+.69*Math.abs(tilt)+(reverse?.11:0),0,.88)).normalize();
  const natural=o.axis.clone();
  o.inflow=true;
  o.axis.lerp(incoming,gain).normalize();
  target.lerp(natural,1-gain).normalize();
  o.departure={axis:target,from:o.axis.clone(),at:time+.10,
    span:1.60+.74*Math.abs(n.dot(flow.pole))+o.bias.x*.34};
  // Keep individual orbital periods and approach from inside or outside
  // the stream, preserving the phase and the curvature of the cut.
  const a=flow.radius/space+.27*(Math.abs(speed)-flow.speed*.45)+.13*(out-.45);
  o.R=lerp(o.R,clamp(a,Math.max(1.48,o.clearance+.17),2.43),.51*gain);
  if(flow.guided){
    o.band=flow.pole;o.sweep=.7*gain;
  }
  return {reverse,along,across,speed,out,gain};
}
