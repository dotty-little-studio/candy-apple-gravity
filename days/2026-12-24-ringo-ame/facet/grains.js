import * as T from 'three/webgpu';
import {buffer} from './shell.js';
import {facetCuts} from './facets.js';
import {gravity,properties,hz} from './dynamics.js';
import {intervals,liftSpeed} from './stage.js';
import {mulberry32} from '../../../shared/random.js';
const V=T.Vector3,Q=T.Quaternion;

// Partition the original thin spall along existing shared edges. No
// billboard sprites, added material, or alteration to the fruit surface.
function islands(tris,span){
  const edge=(a,b)=>a<b?a*1000000+b:b*1000000+a;
  const links=new Map(),adj=[];
  for(let i=0;i<tris.length;i+=3){
    adj[i]=[];
    for(let k=0;k<3;k++){
      const key=edge(tris[i+k],tris[i+(k+1)%3]);
      const j=links.get(key);
      if(j==null)links.set(key,i);
      else {adj[i].push(j);adj[j].push(i);}
    }
  }
  const visited=new Set(),groups=[];
  for(let i=0;i<tris.length;i+=3){
    if(visited.has(i))continue;
    const stack=[i],surface=[],rim=new Map();
    while(stack.length&&surface.length<3*span){
      const j=stack.pop();
      if(visited.has(j))continue;
      visited.add(j);
      for(let k=0;k<3;k++){
        const a=tris[j+k],b=tris[j+(k+1)%3],key=edge(a,b);
        surface.push(a);
        if(!rim.delete(key))rim.set(key,[a,b]);
      }
      stack.push(...adj[j]);
    }
    groups.push({surfaces:[surface],boundary:[...rim.values()]});
  }
  return groups;
}

export function subdivide(net,item,seed){
  const {part,chip}=item;
  if(part.granule||!part.spall||!chip||!(part.kind==='dust'&&part.id%3!==0||
       part.kind==='grit'&&part.id%2===0||part.kind==='flake'&&part.area<.0017))return;
  const faces=islands(part.surfaces[0],part.kind==='dust'?3:4);
  if(faces.length<2)return;
  const rng=mulberry32(931*part.id+seed+chip.batch.id*577);
  const pieces=faces.map(face=>buffer(net,{id:part.id,spall:true,kind:'dust',...face}));
  facetCuts(pieces,net.hit,seed);
  // Cutting an already tiny wedge again can leave a single triangle
  // thinner than Float32 precision. Keep its entire parent, including
  // all of its faces, if this optional subdivision cannot close.
  const measures=pieces.map(p=>properties(p.geometry,1.49,true));
  if(measures.some(m=>!m)||Math.abs(measures.reduce((sum,m)=>sum+m.mass,0)-chip.m.mass)>chip.m.mass*1e-4){
    item.retained=true;
    return;
  }
  const grains=[];
  for(const [index,p] of pieces.entries()){
    const m=measures[index];
    const kick=new V(rng()-.5,rng()-.36,rng()-.5).multiplyScalar(4.8);
    const axis=new V(rng()-.5,rng()-.5,rng()-.5).normalize();
    const drag=(part.kind==='flake'?6:10)+12*rng(),spin=(85+rng()*158)*(rng()<.5?1:-1);
    const mesh=new T.Mesh(p.geometry,item.mesh.material);
    grains.push({part:p,chip:{center:m.center},mesh,parent:item,birth:item.birth,m,kick,axis,drag,spin});
  }
  // The largest grain inherits the cluster's later contacts. Smaller
  // pieces use an analytic air/stone path from the release pose.
  grains.sort((a,b)=>b.m.mass-a.m.mass);
  grains[0].primary=true;
  return grains;
}

const drift=(d,t)=>-Math.expm1(-d*t)/d;
// Integrate one vertical path exactly between field changes. Dust shares
// the rigid bodies' gravity clock without a rigid body per speck. The
// curve starts again from its actual height and speed at each boundary.
export function verticalFlight(birth,height,speed,first,second,turn,field){
  const spans=[];
  let a=0,y=height,v=speed,pull=gravity,ground=0;
  // The field already supplies a sorted timeline. Jump to the birth
  // interval and merge the single drag change only as far as first contact.
  const steps=intervals(field);
  let i=0,end=steps.length;
  while(i<end){
    const mid=(i+end)>>>1;
    if(steps[mid].tick/hz-birth<=1e-9)i=mid+1;else end=mid;
  }
  if(i){
    pull=gravity*steps[i-1].g;
    ground=steps[i-1].ground??0;
  }
  let nextTurn=turn>0&&Number.isFinite(turn)?turn:Infinity;
  let land=Infinity,impact=0;
  for(;;){
    const step=steps[i],change=step?step.tick/hz-birth:Infinity;
    // At equal times the field change still precedes the turn.
    const turning=nextTurn<change,until=turning?nextTurn:change;
    const d=a<turn?first:second,acc=pull,initial=v,at=y;
    const heightAt=t=>d?at+(initial+acc/d)*drift(d,t)-acc*t/d:at+initial*t-.5*acc*t*t;
    const velocityAt=t=>d?initial*Math.exp(-d*t)-acc*drift(d,t):initial-acc*t;
    spans.push({a,heightAt});
    let hi=until-a;
    if(!Number.isFinite(hi)){
      if(ground===-Infinity||!acc&&(initial>=0||d&&at+initial/d>=ground))break;
      hi=1;
      while(heightAt(hi)>ground&&hi<1e6)hi*=2;
    }
    if(hi>0&&heightAt(hi)<=ground){
      let lo=0;
      for(let i=0;i<25;i++){
        const t=(lo+hi)/2;
        if(heightAt(t)>ground)lo=t;else hi=t;
      }
      land=a+hi;impact=-velocityAt(hi);break;
    }
    if(!Number.isFinite(until))break;
    y=heightAt(hi);v=velocityAt(hi);a=until;
    if(turning)nextTurn=Infinity;
    else{
      if(birth*hz<=step.landingTick)v=liftSpeed(v,step.lift);
      pull=gravity*step.g;ground=step.ground??0;i++;
    }
  }
  return {land,impact,ground,heightAt:t=>{
    const s=spans.findLast(s=>s.a<=t)??spans[0];
    return s.heightAt(t-s.a);
  }};
}

// Only a fully settled grain restarts with zero velocity and zero drag.
// intervals() gives each revision (including a rewind) its own array.
// Share the read-only vertical path for an identical stage and height.
const settledFlights=new WeakMap();
function dropFromRest(field,stage,base){
  const steps=intervals(field);
  let stages=settledFlights.get(steps);
  if(!stages)settledFlights.set(steps,stages=new Map());
  let heights=stages.get(stage);
  if(!heights)stages.set(stage,heights=new Map());
  let drop=heights.get(base);
  if(!drop){
    drop=verticalFlight(stage.tick/hz,base,0,0,0,0,field);
    heights.set(base,drop);
  }
  return drop;
}

function trajectory(g,c,floor,field){
  const first=c.track[0],q=first.q.clone().normalize();
  const start=g.m.center.clone().sub(c.center).applyQuaternion(q).add(first.p);
  const fieldAtBirth=field?.changes.findLast(o=>o.tick<=g.birth*hz+1e-6)?.g??1;
  const free=1-Math.sqrt(fieldAtBirth);
  const velocity=c.departure.clone().addScaledVector(g.kick,1-free*.34);
  const normal=c.part.normal.clone().applyQuaternion(q);
  velocity.addScaledVector(normal,Math.max(0,1.5-free*1.02-velocity.dot(normal)));
  // A tumbling sliver loses speed as the broad face turns into the flow.
  // Locate that turn in the initial flight. Integrate two linear-drag
  // intervals analytically, matching both velocity and position at the turn.
  const d=g.drag*(1-.46*free),terminal=gravity/d;
  const spinDrag=7-4.58*free;
  const initial=t=>(velocity.y+terminal)*drift(d,t)-terminal*t;
  const axis=new Q(),face=new V(),wind=new V();
  let turn=0,facing=-1;
  for(let k=0;k<15;k++){
    const t=.037+k*.004;
    axis.setFromAxisAngle(g.axis,g.spin*drift(spinDrag,t)).multiply(q);
    face.copy(g.part.normal).applyQuaternion(axis);
    wind.copy(velocity).multiplyScalar(Math.exp(-d*t));
    wind.y-=fieldAtBirth*gravity*drift(d,t);
    const area=Math.abs(face.dot(wind.normalize()));
    if(area>facing){facing=area;turn=t;}
    if(area>.88)break;
  }
  const diameter=Math.cbrt(6000*g.m.mass/(1.49*Math.PI));
  const drag=d+T.MathUtils.clamp(12/Math.max(.045,diameter)-18,0,145)*(.32+.68*facing);
  const firstY=initial(turn),firstX=drift(d,turn),attenuation=Math.exp(-d*turn);
  const vy=velocity.y*attenuation-gravity*firstX;
  const air=t=>t<=turn?initial(t):firstY+(vy+gravity/drag)*drift(drag,t-turn)-gravity*(t-turn)/drag;
  const travel=t=>t<=turn?drift(d,t):firstX+attenuation*drift(drag,t-turn);
  const pivot=floor+g.part.radius*.19;
  if(field?.changes.length){
    const y=start.y-pivot;
    const path=verticalFlight(g.birth,y,velocity.y,d,drag,turn,field);
    const {land}=path,pop=Math.min(1.9,Math.max(0,path.impact*.085));
    const hop=pop>0?verticalFlight(g.birth+land,path.ground,pop,0,0,0,field):null;
    // After coming to rest a speck stays in place as support goes away.
    // A later gravity return starts another fall from that same point.
    const drops=[];
    let restAt=land+(hop?.land??0),base=hop?.ground??path.ground;
    for(const e of field.stages??[]){
      const at=e.tick/hz-g.birth;
      if(!e.solid||at<restAt)continue;
      const drop=dropFromRest(field,e,base);
      drops.push({at,drop});restAt=at+drop.land;base=drop.ground;
    }
    const sliding=land<=turn?Math.exp(-d*land):attenuation*Math.exp(-drag*(land-turn));
    return {c,q,start,velocity,air:t=>path.heightAt(t)-y,travel,sliding,land,pop,hop,spinDrag,
      ground:path.ground,drops};
  }
  let lo=0,hi=1.6;
  for(let i=0;i<18;i++){
    const t=(lo+hi)*.5;
    if(start.y+air(t)>pivot)lo=t;else hi=t;
  }
  const speed=hi<=turn?terminal-(velocity.y+terminal)*Math.exp(-d*hi):
    gravity/drag-(vy+gravity/drag)*Math.exp(-drag*(hi-turn));
  const pop=Math.min(1.9,Math.max(0,speed*.085));
  const sliding=hi<=turn?Math.exp(-d*hi):attenuation*Math.exp(-drag*(hi-turn));
  return {c,q,start,velocity,air,travel,sliding,land:hi,pop};
}
const up=new V(),temp=new Q();
function pathFor(g,c,floor,field){
  if(g.flight?.c!==c||g.version!==field?.version){
    g.flight=trajectory(g,c,floor,field);g.version=field?.version;g.rest=null;
  }
  return g.flight;
}
export function placeGrain(g,seconds,floor,field,stage){
  const {mesh,parent,m,spin,axis}=g,c=parent.chip;
  const age=Math.max(0,seconds-g.birth);
  const {q,start,velocity,land,air,pop,hop,ground=0,drops}=pathFor(g,c,floor,field);
  if(g.rest&&g.rest.c===c&&age>=g.rest.since){
    mesh.position.copy(g.rest.p);mesh.quaternion.copy(g.rest.q);return;
  }
  const hopTime=hop?.land??2*pop/gravity;
  const t=Math.min(land,age),bounce=T.MathUtils.clamp(age-land,0,hopTime);
  const plane=stage?.solid===false?-Infinity:stage?.supportY??stage?.level??floor;
  const p=mesh.position,rot=mesh.quaternion;
  if(g.primary){
    p.copy(parent.mesh.position);
    rot.copy(parent.mesh.quaternion);
    return;
  }
  const travel=g.flight.travel(t)+.42*g.flight.sliding*drift(54,bounce);
  p.copy(start).addScaledVector(velocity,travel);
  // The flight already includes the full vertical displacement. Ground
  // is a landing offset (or -Infinity in 0 G), never an in-flight offset.
  const height=start.y+air(t);
  p.y=height;
  rot.setFromAxisAngle(axis,spin*drift(g.flight.spinDrag??7,t+.38*bounce)).multiply(q);
  // A larger secondary flake rocks down onto its broad face after
  // first contact. Tilt around its own centre, then solve the lowest
  // vertex again. The support cannot penetrate the stone.
  const rock=g.part.strip&&!g.part.fleck?.105:0;
  if(rock&&age>land){
    const normal=g.part.normal.clone().applyQuaternion(rot).normalize();
    const turn=new Q().setFromUnitVectors(normal,up.set(0,normal.y<0?-1:1,0));
    const u=(age-land)/rock;
    const fall=T.MathUtils.smoothstep(u,0,1);
    const tilt=.88*fall+.13*Math.sin(Math.PI*T.MathUtils.clamp(u,0,1));
    rot.premultiply(new Q().slerp(turn,tilt));
  }
  p.sub(up.copy(m.center).applyQuaternion(rot));
  if(age>=land||height-plane<g.part.radius*2){
    up.set(0,1,0).applyQuaternion(temp.copy(rot).invert());
    const a=mesh.geometry.attributes.position.array;
    let low=Infinity;
    for(let k=0;k<a.length;k+=3)low=Math.min(low,a[k]*up.x+a[k+1]*up.y+a[k+2]*up.z);
    if(age>=land){
      const again=drops?.findLast(d=>age>=d.at);
      const rise=again?again.drop.heightAt(Math.min(age-again.at,again.drop.land)):
        hop?hop.heightAt(bounce):ground+pop*bounce-.5*gravity*bounce*bounce;
      p.y=floor-low+rise;
    }
    p.y=Math.max(p.y,plane-low);
    const last=drops?.at(-1);
    const since=Math.max(land+Math.max(hopTime,rock),last?last.at+last.drop.land:0);
    if(age>=since&&!(stage?.solid&&plane<stage.level))g.rest={c,since,p:p.clone(),q:rot.clone()};
  }
}

// A fixed inspection lens picked from the actual fan. Do not chase the
// brightest pixel, which changes identity as each grain turns.
export function grainFocus(group,floor,field){
  const fall=group.grains.filter(g=>!g.primary);
  if(!fall.length||fall.some(g=>!g.parent.chip.track.length))return null;
  const points=fall.map(g=>{
    const f=pathFor(g,g.parent.chip,floor,field);
    if(!Number.isFinite(f.land))return null;
    const point=f.start.clone().addScaledVector(f.velocity,f.travel(f.land)).setY(floor+(f.ground??0));
    return {point,at:g.birth+f.land};
  }).filter(Boolean);
  if(!points.length)return null;
  let best=0,focus;
  for(const {point} of points){
    const sum=new V();let w=0,at=Infinity;
    for(const other of points){
      const d=point.distanceToSquared(other.point);
      const weight=Math.exp(-d/.091);
      sum.addScaledVector(other.point,weight);w+=weight;
      if(d<.12)at=Math.min(at,other.at);
    }
    const score=w*T.MathUtils.smoothstep(Math.hypot(point.x,point.z),.84,1.21);
    if(score>best){best=score;focus={point:sum.divideScalar(w),at};}
  }
  return focus??points[0];
}
