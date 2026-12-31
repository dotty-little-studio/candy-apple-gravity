import {MathUtils,Vector3 as V,Line3,Box3,Ray,Matrix4,Mesh,BufferGeometry} from 'three/webgpu';
import {arc,rimTolerance} from './cut.js';

// Reject strips outside the pointer ray. The proxy shares the original
// shell's indices and vertices without touching the visible draw range.
export function shellPicker(shell){
  const source=shell.geometry,geometry=new BufferGeometry(),boxes=[];
  const proxy=new Mesh(geometry,shell.material);
  geometry.setIndex(source.index);
  for(const name of ['position','normal','uv'])geometry.setAttribute(name,source.attributes[name]);
  geometry.boundingSphere=source.boundingSphere;
  const inverse=new Matrix4(),ray=new Ray(),v=new V();
  for(let i=0;i<source.index.count;i+=144){
    const box=new Box3();
    for(let k=i;k<Math.min(i+144,source.index.count);k++)
      box.expandByPoint(v.fromBufferAttribute(source.attributes.position,source.index.getX(k)));
    boxes.push(box.expandByScalar(1e-7));
  }
  // Most orbit contacts miss the whole fruit. Reject these in one test
  // before walking the same triangle ranges used for exact occlusion.
  const bounds=new Box3();
  for(const box of boxes)bounds.union(box);
  return (caster,world=shell.matrixWorld)=>{
    proxy.matrixWorld.copy(world);
    ray.copy(caster.ray).applyMatrix4(inverse.copy(world).invert());
    if(!ray.intersectsBox(bounds))return;
    const hits=[];
    for(let i=0;i<boxes.length;i++)if(ray.intersectsBox(boxes[i])){
      geometry.setDrawRange(144*i,144);proxy.raycast(caster,hits);
    }
    return hits.sort((a,b)=>a.distance-b.distance)[0];
  };
}

// A mouse usually reports 0.5. Many touch screens report a constant
// 0.5 or 1 as well. Only trust varying finger pressure, or a pen with
// actual pressure information. Store the peak before the finger lifts.
export function sensePressure(g,event){
  const {pointerType:type,pressure:p}=event;
  if(g.sent||g.turn||g.long||!(p>0&&p<=1)||type!=='pen'&&type!=='touch')return;
  g.low=Math.min(g.low??p,p);
  g.peak=Math.max(g.peak??p,p);
  if(type==='pen'&&g.peak!==.5||g.peak-g.low>.04){
    g.force=Math.min(g.ceiling,.49+1.21*g.peak**1.18);
    g.sensed=g.peak;
  }
}

// Measure a short stroke in projected apple diameters. Only sample the
// input endpoints. Simulation and replay store the resulting impulse.
export function stroke(dx,dy,ms,diameter,level,left,held){
  const d=Math.hypot(dx,dy);
  const swiped=d>Math.max(7,diameter*.027);
  const speed=(d/diameter)*1000/Math.max(16,ms);
  // A long press can aim the fracture, but its force stays fixed in C.
  const flick=swiped&&!held?MathUtils.smoothstep(speed,.48,2.85):0;
  const force=Math.min(1.93,level+(.72-.24*level)*flick);
  const swipe=swiped?new V(dx,dy,0).normalize():new V(left?.82:-.82,-.51,0);
  return {force,swipe,flick};
}

// Distances are in visible fruit diameters, so a quick short flick on a
// phone and a longer mouse sweep yield the same directional impulse.
export function isFlick(distance,ms,diameter){
  return ms<150&&distance/diameter>Math.max(.045,.00165*ms);
}

// Save the rim at this point in history. Looking up the latest fracture
// chart during a rewind would let future holes affect the current tap.
export function exposedEdge(net,fixed){
  const segments=fixed.boundary.map(([i,j])=>{
    const a=net.nodes.get(i),b=net.nodes.get(j);
    return {a,b,line:new Line3(a.p,b.p)};
  });
  const q=new V();
  return (p,uv)=>{
    const x=(uv.x*256-74)*Math.PI/128,y=(85-(1-uv.y)*192)*.017;
    let hole=false;
    for(const {a,b,line} of segments){
      if(line.closestPointToPoint(p,true,q).distanceToSquared(p)<rimTolerance**2)return true;
      // Count crossings along the meridian, starting at the intact collar.
      const u=arc(a.x-x),v=u+arc(b.x-a.x);
      if((u>0)!==(v>0)&&y<a.y-u*(b.y-a.y)/(v-u))hole=!hole;
    }
    return !hole;
  };
}

export function pickSugar(ray,coat,hit,local){
  if(!coat?.coat?.visible)return {p:local};
  // A raised plate can now be picked on its exposed edge, even when the
  // screen point is over a hole. Undo its hinge to find the material point.
  const lip=ray.intersectObjects(coat.held.map(o=>o.mesh),false)[0];
  if(lip&&lip.distance<=hit.distance+.002){
    const item=coat.held.find(o=>o.mesh===lip.object);
    const p=lip.object.worldToLocal(lip.point.clone());
    return {p,lip:item.part.id};
  }
  // The near edge of a medium tap can chip out exactly under the finger.
  // Catch that notch only while its own plate is still present. The
  // fracture chart projects the press onto the nearest surviving face.
  let closest=.085**2,match;
  for(const {part} of coat.held){
    if(!part.notch)continue;
    const d=part.notch.distanceToSquared(local);
    if(d<closest){closest=d;match=part;}
  }
  if(match)return {p:local,lip:match.id};
  return coat.edge(local,hit.uv)?{p:local}:null;
}
