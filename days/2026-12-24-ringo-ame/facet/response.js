import {MathUtils,Vector3,Line3} from 'three/webgpu';
const {clamp}=MathUtils;

// The normal push and the travelling finger do different work at the
// lip. Use local thickness for resistance, bounded so all three pressure
// settings remain usable at both the shoulder and the thick lower edge.
export function response(hit,force,depth){
  const flick=hit.flick??0;
  const energy=(force+.32*flick*MathUtils.smoothstep(force,.71,1.4))/clamp(depth**.28,.86,1.18);
  const mode=energy<.76?'score':energy<1.31?'lift':'break';
  return {mode,energy,flick};
}

// Only a still-bonded strip flanked by two scored lips can come away as
// one piece. Find the nearest *edges*, not the centres of the old taps.
export function betweenScores(mesh,patches,lost,contact,hit,force){
  if(!hit.press||hit.fromTurn||force<.76||patches.length<2||
    patches.filter(p=>p.rise&&!lost.has(p.primary.id)).length<2)return;
  const {p,n}=contact,near=new Map(),q=new Vector3(),line=new Line3();
  for(const e of mesh.borders().values()){
    if(e.id!==0||!e.other||lost.has(e.other))continue;
    const patch=mesh.cells[e.other].patch;
    if(!patch?.rise||n.dot(patch.n)<.72)continue;
    line.set(mesh.nodes.get(e.a).p,mesh.nodes.get(e.b).p);
    line.closestPointToPoint(p,true,q);
    const d=q.distanceTo(p);
    if(d>.295||d>=(near.get(patch)?.d??Infinity))continue;
    near.set(patch,{patch,d,q:q.clone(),dir:q.clone().sub(p).projectOnPlane(n).normalize()});
  }
  let best,cost=Infinity;
  for(const a of near.values())for(const b of near.values()){
    if(a===b||a.d<.012||b.d<.012||a.d+b.d>.49)continue;
    const opposed=-a.dir.dot(b.dir);
    if(opposed<.57)continue;
    const rank=a.d+b.d+.18*(1-opposed);
    if(rank>=cost)continue;
    cost=rank;
    const axis=b.q.clone().sub(a.q).projectOnPlane(n).normalize();
    if(axis.dot(hit.shear)<0)axis.negate();
    best={a:a.patch,b:b.patch,axis,span:a.d+b.d};
  }
  return best;
}

// Propagate along a shared edge, never across bare fruit. At most one
// neighbour can come away in the wake of a single stroke.
export function nextPlate(patches,source,hit,force,bridges,lost){
  if(!source?.press||hit.fromTurn||source.load===0&&source.mode!=='break')return;
  let next,peak=.53;
  for(const p of patches){
    if(p===source||!p.press||!p.rise||lost.has(p.primary.id))continue;
    const span=bridges.get(p)??0;
    if(span<.043)continue;
    const ahead=p.p.clone().sub(source.p).normalize().dot(hit.shear);
    const load=Math.min(1,span/.28)*(.62+.25*force+.29*(hit.flick??0)*ahead)
      +p.rise.to*.38-p.p.distanceTo(source.p)*.26;
    if(load>peak){next=p;peak=load;}
  }
  return next;
}
