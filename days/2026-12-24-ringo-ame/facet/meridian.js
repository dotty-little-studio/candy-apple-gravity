import {MathUtils,Vector3 as V} from 'three/webgpu';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';
import {mulberry32} from '../../../shared/random.js';
import {arc} from './cut.js';

const {clamp}=MathUtils,noise=new ImprovedNoise();
// Material coordinates on apple #2. A longitude can pass round the
// shoulder and down the belly, well beyond one local tangent plane.
export function meridian(hit,contact,action,seed,profile){
  if(!action||hit.fromTurn||contact.d>.012||!(hit.row>44&&hit.row<132))return;
  const {p,depth}=contact;
  const a=Math.PI-hit.col*Math.PI/128;
  const flute=Math.cos(5*a+.29*p.y+.38*Math.sin(2*a+.4));
  // A groove can catch a glancing stroke. Scores that cross the groove
  // and abrupt changes in section can divert an upright stroke as well.
  const stem=new V(0,1,0).projectOnPlane(contact.n).normalize();
  const alignment=stem.dot(profile.direction);
  const directed=hit.vertical||action.flick>.05;
  if(directed){
    const pull=Math.abs(alignment)-.19*flute-.31*profile.contrast-
      .37*profile.edgeWeight-.21*(profile.mean-1);
    if(pull<.69)return;
  }else if(action.mode!=='break'||flute>-.58-.30*profile.memory)return;
  const x0=(hit.col-74)*Math.PI/128,y0=(85-hit.row)*.017;
  const rnd=mulberry32(seed+Math.round(211*p.y+351*p.x-769*p.z));
  const direction=directed?Math.sign(alignment):(p.y>.18?-1:1);
  const side=Math.sign(Math.sin(3*a+.6*p.y))||1;
  const gain=clamp((action.energy-.85)*.51,0,.55);
  const width=(.30+.17*rnd()+.21*gain)/clamp(depth**.23,.88,1.19);
  const arrest=clamp(profile.reach-.26*profile.contrast-.22*profile.memory,.5,1);
  const top=y0+arrest*(clamp(.68+.18*rnd()+gain*.26+(direction>0?.13:0),y0+.20,1.01)-y0);
  const bottom=y0+arrest*(clamp(-.63-.19*rnd()-gain*.25-(direction<0?.14:0),-1.035,y0-.20)-y0);
  const tilt=(rnd()-.5)*.29,bow=(rnd()-.5)*.42;
  const notch=.17+.36*rnd(),jog=(rnd()-.5)*.69;
  const tip=(rnd()-.4)*.78,heel=(rnd()-.55)*.85;
  const phase=rnd()*36,lean=(rnd()-.46)*.32;
  const v=new V(Math.sin(a),0,-Math.cos(a)).multiplyScalar(side);
  const axis=new V(0,side,0),radial=new V(Math.cos(a),0,Math.sin(a));
  function field(q){
    const x=q.y-y0,dy=side*arc(q.x-x0);
    const t=x/(x>0?top-y0:y0-bottom);
    const turn=tilt*x+bow*x*x+jog*Math.max(0,direction*x-notch);
    const scratch=k=>.049*noise.noise(5*x,k,phase)+.013*noise.noise(24*x,k,phase);
    const offset=dy-turn+.036;
    const front=offset+scratch(.17)+.031*(q.depth-depth);
    const rear=width*(1-.36*t*t)+lean*x+scratch(.72)-.056*(q.depth-depth);
    // The two flanks take different paths and stop on oblique, chipped
    // ends. Clip before the collar and before the solid pool of sugar.
    const back=Math.min(rear-offset,.745-q.y+scratch(9+dy*4),
      top-q.y+tip*offset+scratch(dy*6+4)-.65*Math.max(0,offset-.13),
      q.y-bottom+heel*offset+scratch(dy*6+8)-.56*Math.max(0,offset-.17));
    return {x,t,front,back};
  }
  return {field,v,axis,radial,direction};
}

// Open around the still bonded side of the actual curved sheet. An
// upright axis lets both ends clear the fruit while keeping the entire
// shoulder-to-base profile on one rigid body.
export function sideHinge(mesh,primary,run,members=[primary]){
  let pivot,high=-Infinity,low=Infinity,azimuth=-Infinity;
  const inner=mesh.inner.attributes,tmp=new V(),p=new V();
  const ids=new Set(members.flatMap(c=>c.tris));
  for(const id of ids){
    p.setScalar(0);
    for(const [i,f] of mesh.nodes.get(id).src)p.addScaledVector(tmp.fromBufferAttribute(inner.position,i),f);
    const d=p.dot(run.v);
    const beta=Math.atan2(d,p.dot(run.radial));
    if(beta>azimuth){azimuth=beta;pivot=p.clone();}
    high=Math.max(high,d);
    low=Math.min(low,d);
  }
  const angle=clamp(.14/(high-low),.17,.35);
  // A lobed shoulder isn't a surface of revolution. Offset the hinge just
  // enough for the inner skin to clear its own tangent planes. Dividing
  // the gap by sin(theta) makes it linear in tan(theta/2), so only the
  // two endpoints need testing for every vertex.
  const normal=new V(),turn=new V(),t=Math.tan(angle*.5);
  let clearance=0;
  for(const id of ids){
    p.setScalar(0);normal.setScalar(0);
    for(const [i,f] of mesh.nodes.get(id).src){
      p.addScaledVector(tmp.fromBufferAttribute(inner.position,i),f);
      normal.addScaledVector(tmp.fromBufferAttribute(inner.normal,i),f);
    }
    p.sub(pivot).y=0;
    const start=turn.crossVectors(run.axis,p).dot(normal);
    const end=start-t*p.dot(normal);
    const push=normal.dot(run.radial),full=push+t*normal.dot(run.v);
    if(push>.04)clearance=Math.max(clearance,-start/push);
    if(full>.04)clearance=Math.max(clearance,-end/full);
  }
  pivot.addScaledVector(run.v,Math.min(clearance,.16));
  return {support:primary,joint:{pivot,axis:run.axis,angle}};
}

// A convex hull of the whole sheet would bridge its hollow side and
// start inside the apple. Group the actual paired skin triangles into
// short arcs. They share one rigid body, mass and angular velocity.
export function curvedHulls(part,center){
  const g=part.geometry,{position:p,uv}=g.attributes;
  const tangent=new V(part.normal.z,0,-part.normal.x).normalize();
  const tmp=new V(),groups=new Map();
  for(let j=0;j<g.groups[0].count;j+=3){
    const a=g.index.getX(j),b=g.index.getX(j+1),c=g.index.getX(j+2);
    const row=Math.floor((uv.getY(a)+uv.getY(b)+uv.getY(c))*192/33);
    const across=tmp.fromBufferAttribute(p,a).sub(center).dot(tangent);
    const key=row*32+Math.floor(across/.225);
    if(!groups.has(key))groups.set(key,new Set());
    groups.get(key).add(a).add(b).add(c);
  }
  return [...groups.values()].map(ids=>{
    const pts=[];
    for(const i of ids){
      for(const k of [i,i+1]){
        tmp.fromBufferAttribute(p,k).sub(center);
        pts.push(tmp.x,tmp.y,tmp.z);
      }
    }
    return new Float32Array(pts);
  });
}
