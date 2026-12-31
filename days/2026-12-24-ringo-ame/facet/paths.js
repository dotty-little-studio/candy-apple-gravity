import {MathUtils,Vector3 as V,Triangle} from 'three/webgpu';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';
import {mulberry32} from '../../../shared/random.js';
import {response} from './response.js';
import {meridian,sideHinge} from './meridian.js';
import {resistance,divide} from './weakness.js';
import {firmTap,measureBond} from './bond.js';
const noise=new ImprovedNoise();
const {clamp}=MathUtils;

// Work in the tangent plane at the actual contact. Re-project the path
// onto the original triangles by interpolating the two signed crack fronts.
export function nearest(mesh,cell,p){
  const tri=new Triangle(),closest=new V(),q=new V(),w=new V();
  const a=cell.tris;
  let best=Infinity,at;
  for(let i=0;i<a.length;i+=3){
    const x=mesh.nodes.get(a[i]),y=mesh.nodes.get(a[i+1]),z=mesh.nodes.get(a[i+2]);
    if(x.p.distanceToSquared(p)>best+.0025+.10*Math.sqrt(best))continue;
    tri.set(x.p,y.p,z.p);
    tri.closestPointToPoint(p,q);
    const d=q.distanceToSquared(p);
    if(d>=best||!tri.getBarycoord(q,w))continue;
    best=d;closest.copy(q);
    at={p:closest,depth:x.depth*w.x+y.depth*w.y+z.depth*w.z,
      n:x.n.clone().multiplyScalar(w.x).addScaledVector(y.n,w.y).addScaledVector(z.n,w.z).normalize(),
      toward:tri.getMidpoint(new V()).sub(q)};
  }
  return {...at,d:Math.sqrt(best)};
}

// Break up only the material detached by a local crack. Each cut runs
// from one real edge to another. Retain the long side of one flake and
// grind a much smaller corner into flecks, instead of a uniform tessellation.
function cleave(mesh,cell,n,rng,fraction,min,max=Infinity){
  if(cell.area<2.2*min)return;
  const pts=Array.from(new Set(cell.tris),id=>mesh.nodes.get(id).p);
  function far(p){
    let best=-1,result;
    for(const q of pts){
      const d=q.distanceToSquared(p);
      if(d>best){best=d;result=q;}
    }
    return result;
  }
  const a=far(pts[0]),b=far(a);
  for(let k=0;k<3;k++){
    const axis=b.clone().sub(a).projectOnPlane(n).normalize().applyAxisAngle(n,(rng()-.5)*1.5);
    if(rng()<.5)axis.negate();
    let lo=Infinity,hi=-Infinity;
    for(const q of pts){const d=q.dot(axis);lo=Math.min(lo,d);hi=Math.max(hi,d);}
    const at=lo+(hi-lo)*(k&&max===Infinity?.36+.23*rng():fraction);
    const amp=Math.min(.014,(hi-lo)*.09),phase=rng()*30;
    const half=mesh.cut(cell,({p})=>p.dot(axis)-at+amp*noise.noise(p.x*39+phase,p.y*39,p.z*39),min,undefined,max);
    if(half)return half;
  }
}

// The very first splinters come from the crushed lip. A second band
// remains bonded to the rising sheet until it pulls away from the fruit.
function crush(mesh,lip,n,rng,force){
  const pieces=[lip];
  const target=clamp(Math.round(lip.area*500+force*2),4,13);
  const size=(a,b)=>b.area-a.area;
  for(let i=1;i<target;i++){
    pieces.sort(size);
    const parent=pieces[i<3?0:Math.min(1,pieces.length-1)];
    const half=cleave(mesh,parent,n,rng,.29+.31*rng(),.00028);
    if(!half)break;
    pieces.push(half);
  }
  // Keep these tiny fragments as real pieces of film, with a complementary
  // wedge left at the contact. They can be smaller than the base grid.
  for(let i=0;i<3;i++){
    pieces.sort(size);
    const parent=pieces.findLast(c=>c.area>.00034);
    if(!parent)break;
    const grit=cleave(mesh,parent,n,rng,.22+.24*rng(),.000085);
    if(grit)pieces.push(grit);
  }
  return pieces.sort(size).reverse();
}

export function nucleate(mesh,contact,hit,force,seed,span,scar,lost,adhesion){
  const {p,n,depth}=contact;
  const action=hit.press?response(hit,force,depth):null;
  // An existing rim concentrates the load. Preserve its path and the
  // motion of a neighbouring loose lip when the tap lies within reach.
  let end,dist=.34;
  if(!span&&contact.d<.012&&mesh.cells.length>1){
    for(const {id,other,a} of mesh.borders().values()){
      if(id!==0||other===undefined)continue;
      const q=mesh.nodes.get(a).p,d=p.distanceTo(q);
      if(d<dist){dist=d;end=q;}
    }
  }
  const profile=action&&!span?resistance(mesh,hit,contact,action,end,scar):null;
  const run=profile&&meridian(hit,contact,action,seed,profile);
  const sweep=action?.flick??0;
  // The same initial tap used to stamp the same outline on every
  // cheek. Vary the span continuously in material space. Local chips
  // and short branches respond to a finer scale of the same surface.
  const impact=!end&&!run&&!span&&action?.mode==='break'&&!sweep;
  const grain=impact?clamp(2.1*noise.noise(2.4*p.x,2.7*p.y,2.2*p.z),-1,1):0;
  const fan=impact?clamp(2.4*noise.noise(3.2*p.z+1,2.4*p.x,2.8*p.y+7),-1,1):0;
  // Tie the fine edge to the material position, including during swipes.
  const variety=impact?Math.round(17*grain+21*fan):profile&&(sweep||run||end)?
    Math.round(153*p.y+81*p.x-273*p.z):0;
  const random=mulberry32(seed+variety);
  const shear=hit.shear.clone().projectOnPlane(n).normalize();
  if(shear.lengthSq()<.1)shear.set(1,0,0).projectOnPlane(n).normalize();
  const into=contact.toward.clone().projectOnPlane(n).normalize();
  const v=contact.d>.012?into.applyAxisAngle(n,(random()-.5)*.74):
    shear.applyAxisAngle(n,(random()-.5)*1.5);
  if(impact)v.applyAxisAngle(n,fan*1.23);
  let reach=0;
  if(end&&dist>.045){
    v.lerp(end.clone().sub(p).projectOnPlane(n).normalize(),.79).normalize();
    reach=dist+.04;
  }
  // On a flick the long cut runs along the stroke. Keep the positive
  // direction for the leading tip and the trailing side shorter.
  if(span)v.crossVectors(n,span.axis).normalize();
  else if(sweep>0){
    const target=n.clone().cross(profile.direction).normalize();
    if(target.dot(v)<0)v.negate();
    v.lerp(target,.96*Math.sqrt(sweep)).normalize();
  }
  if(profile?.memory&&!run){
    const target=scar&&scar.weight>=profile.edgeWeight?
      (scar.d>.045?scar.q.clone().sub(p):n.clone().cross(scar.axis)):end.clone().sub(p);
    target.projectOnPlane(n).normalize();
    if(scar&&scar.d<=.045&&target.dot(v)<0)target.negate();
    v.lerp(target,.81*profile.memory).normalize();
    reach=Math.max(reach,(scar?.d??0)+.045);
  }
  if(run)v.copy(run.v);
  const u=run?new V(0,run.direction,0):v.clone().cross(n).normalize();
  const length=profile&&action.mode==='break'?clamp((.214+.08*force+.023*action.flick)*
    profile.reach*(1-.18*profile.contrast+.19*profile.memory),.19,.49):
    action?clamp((.214+.08*force+.023*action.flick)/depth**.27,.197,.381):
    clamp((.20+.084*force)/Math.sqrt(depth),.164,.376);
  const minus=length*(.63+.55*random())*(1-.26*sweep)*(1+.28*grain-.23*fan);
  const plus=length*(.76+.6*random())*(1+.23*sweep)*(1+.29*grain+.4*fan);
  const width=Math.max(reach,length*(.61+.36*random())*(1-.2*sweep)*(1+.36*grain-.18*fan)),phase=random()*51;
  const corner=mulberry32(seed+variety+601);
  const left=corner()*1.13-.57,right=corner()*1.12-.57;
  const bend=.04+.41*corner(),jog=(corner()-.52)*1.55;
  const shoulder=(corner()-.52)*1.31,skew=(corner()-.56)*.78;
  const arch=(random()-.42)*.94,slope=random()*.44-.22;
  const scratch=(x,y)=>noise.noise(10*x,10*y,phase)*.029+
       noise.noise(36*x,36*y,phase+5)*.009;
  const pu=p.dot(u),pv=p.dot(v);
  const guide=profile?.scar;
  const targetV=guide?.q.dot(v);
  const field=run?.field??(({p:q,depth:h})=>{
    const x=q.dot(u)-pu,y=q.dot(v)-pv;
    if(span){
      // A new strip is clipped out of cell 0 only. Follow existing cut
      // boundaries where they cross the envelope, never fill old holes.
      const half=.134+.19*span.span;
      const front=y+half*.68+scratch(x,.08)+.18*x;
      const back=Math.min(half-y+scratch(x,.47)-.11*x,
        .145+.68*span.span-Math.abs(x)-.24*Math.abs(y)+scratch(y,.26));
      return {x,y,t:x/(.145+.68*span.span),front,back};
    }
    const t=x/(x<0?minus:plus);
    // Local changes of thickness turn the primary tip and shorten the
    // return crack. The fronts meet at different angles at either end.
    const f=arch*x*t+slope*x-.031+scratch(x,.08)+(profile?.095:.041)*(h-depth)
      +jog*Math.max(0,-x-bend*minus);
    // Blend the approaching front into the real hairline in the sugar.
    const front=guide?MathUtils.lerp(y-f,q.dot(v)-targetV,
      .84*guide.weight*(1-MathUtils.smoothstep(q.distanceTo(guide.q),.018,.165))):y-f;
    const rear=width+.32*f+skew*x+shoulder*Math.max(0,x-.04)
      -.28*x*t+scratch(x,.47)-.068*(h-depth);
    const back=Math.min(rear-y,minus+x+front*left+scratch(y,.18),
      plus-x+front*right-.34*Math.max(0,front-width*.36)+scratch(y,.57));
    return {x,y,t,front,back};
  });
  function signed(a){
    if(run?Math.abs(a.p.x-p.x)+Math.abs(a.p.z-p.z)>1.75:
        a.p.distanceToSquared(p)>.81||a.n.dot(n)<.43)return 1;
    const s=field(a);
    // Keep one row bonded at the collar and foot. Azimuth is periodic.
    return Math.max(-s.front,-s.back,-1.078-a.y,a.y-1.337);
  }
  const base=mesh.cells[0];
  // A narrow remnant between old cuts can be smaller than a first
  // plate. Let it leave as one chip down to the existing grit scale.
  const minimum=action?.mode==='break'&&mesh.cells.length>1 ? .00033 : .001;
  const primary=mesh.cut(base,signed,minimum,p,Infinity,run?2:undefined);
  if(!primary)return;
  const bond=profile&&firmTap(hit,force)?measureBond(mesh,primary,profile,lost,force,adhesion):null;
  if(bond)action.mode=bond.mode;
  const members=[primary],chips=[];
  // A narrow scallop starts on the impact lip and can escape before
  // the large shell lifts. Its size is independent of the main span.
  const r=action?Math.min(.36*Math.sqrt(primary.area),
    clamp((.037+.031*action.energy+.023*random())/depth**.24,.042,.132)):
    clamp((.083+.026*random()+.017*force)/Math.sqrt(depth),.075,.141);
  const power=1.3+corner()*1.12,tilt=(corner()-.5)*1.38;
  const start=.009*(corner()-.5),l=.55+.49*corner(),rightLip=.6+.58*corner();
  const chip=action&&(action.mode==='score'||bond?.peel||primary.area<.008||span)?null:mesh.cut(primary,a=>{
    const {x,front}=field(a);
    const dx=(x-start+tilt*front)/r;
    const curve=Math.pow(Math.abs(dx)*(dx<0?l:rightLip),power);
    return front+r*(curve-.78)+.009*noise.noise(49*x,37*front,phase);
  },.00048,undefined,action?primary.area*.19:Infinity);
  const scatter=mulberry32(seed+variety+2981);
  if(action){
    const {mode,energy,flick}=action,through=mode==='break';
    // A crushed notch opens before the hinge turns. Preserve one larger
    // flake, divide the remainder from the edge inward, and stop well
    // before the whole film is milled into powder.
    if(chip)chips.push(chip);
    const many=bond?1+Math.floor(bond.crush*(5.7+2.3*profile.contrast)):
      through?clamp(Math.floor(3.9+energy*1.35+scatter()*2.5+
      (profile?1.9*profile.contrast-2.2*(profile.mean-1):0)),5,10):2+Math.floor(scatter()*2);
    for(let i=1;chip&&i<many;i++){
      const edge=chips.reduce((a,b)=>a.area>b.area?a:b);
      const bit=cleave(mesh,edge,n,scatter,.17+.24*scatter(),.00027);
      if(!bit)break;
      chips.push(bit);
    }
    if(through&&chips.length){
      const grains=bond?Math.floor(3.1*bond.crush):1+Math.floor(2.3*scatter()+flick);
      for(let i=0;i<grains;i++){
        const edge=chips.filter(c=>c.area>.00052).sort((a,b)=>a.area-b.area)[0];
        if(!edge)break;
        const grain=cleave(mesh,edge,n,scatter,.13+.17*scatter(),.000075);
        if(grain){grain.fine=true;chips.push(grain);}
      }
    }
    // Retain a large, continuous arch. A long irregular corner follows
    // it out. The steeper the stroke, the more of the corner tears away.
    const lip=[],wings=new Set();
    const cross=through&&profile&&!bond?.peel&&profile.drive>.81;
    if(cross){
      const wing=divide(mesh,{primary,profile,field,u,p,meridian:run?.direction},p,profile.drive);
      if(wing){lip.push(wing);wings.add(wing);}
    }else if(through&&!bond?.peel&&!span&&!run&&primary.area>.026&&fan<.62&&(!sweep||profile.drive>.54)){
      const sign=scatter()>.5?1:-1;
      const limit=.53+.24*scatter()-.1*flick,lean=(scatter()-.46)*.59;
      const wing=mesh.cut(primary,a=>{
        const {x,t,front}=field(a);
        return (limit-sign*t)*length+front*lean+scratch(x,front);
      },.009,undefined,primary.area*.255);
      if(wing){lip.push(wing);wings.add(wing);}
    }
    if(!span&&!run&&primary.area>.023&&(!bond||bond.crush>.2)){
      const count=bond?Math.ceil(bond.crush*(cross?1:2.5)):through&&!cross?2+Math.floor(scatter()*2):1;
      for(let i=0;i<count;i++){
        if(primary.area<.025)break;
        const edge=cleave(mesh,primary,n,scatter,(through?.054:.036)+.033*scatter(),
          .00072,primary.area*(through?.126:.073));
        if(!edge)break;
        lip.push(edge);
      }
    }
    members.push(...lip);
    const {joint,support}=run?sideHinge(mesh,primary,run,members):chooseSupport(mesh,members,p,v,n);
    const patch={seed,support,p:p.clone(),n,u,v,depth,field,primary,members,chips,lip,wings,joint,
      strength:.93+random()*.13,load:0,old:0,press:true,mode,energy,flick,meridian:run?.direction,
      profile,bond,split:!!cross&&[...wings].some(c=>c.area>primary.area*.22)};
    for(const c of [...members,...chips])c.patch=patch;
    return patch;
  }
  if(chip)chips.push(...crush(mesh,chip,n,scatter,force));
  // Tip branches divide the real surface, but their buried ligaments
  // remain intact until the load reaches the through-crack threshold.
  const tip=.29+.26*random(),lean=(random()-.55)*.85;
  for(const sign of [1,-1]){
    if(sign<0&&random()<.46)continue;
    const wing=mesh.cut(primary,a=>{
      const {x,t,front}=field(a);
      return (tip-sign*t)*length+front*lean+scratch(x,front);
    },.0035);
    if(wing)members.push(wing);
  }
  // Carry irregular flakes on the far side of the crushed notch. These
  // are not free at the first tap. They share the same pinned transform.
  const lip=[];
  for(const member of members){
    if(member.area<.011)continue;
    const depth=.055+.037*scatter(),skew=(scatter()-.5)*.27;
    const strip=mesh.cut(member,a=>{
      const {front,x}=field(a);
      return front-depth+skew*x+.012*noise.noise(43*x,front*27,phase);
    },.0022);
    if(!strip)continue;
    const corners=[strip];
    // One side tears as a long crescent, the opposite tip crumbles.
    const long=lip.length===0||member===members.at(-1)&&members.length>2;
    const count=long?2:clamp(Math.ceil(strip.area*250),2,5);
    for(let j=1;j<count;j++){
      corners.sort((a,b)=>b.area-a.area);
      const fragment=cleave(mesh,corners[0],n,scatter,long?.21:.29+.23*scatter(),.00035);
      if(!fragment)break;
      corners.push(fragment);
    }
    lip.push(...corners);
  }
  // Chip off a few splinters where the second front reaches the rim.
  // Preserve the largest crescents. Small satellites are still joined
  // to the same lifted surface until their own ligament tears.
  const shards=lip.filter(c=>c.area>.0015&&c.area<.008);
  for(const c of shards.slice(0,Math.ceil(force*2.5))){
    const bit=cleave(mesh,c,n,scatter,.29+.11*scatter(),.00028);
    if(bit)lip.push(bit);
  }
  members.push(...lip);
  // Grind only the thin, already-spalled surface into sugar fines. Each
  // sub-piece inherits its parent's depth field so adjoining wedges match.
  const fines=[],roots=chips.slice(0,Math.min(3,Math.floor(chips.length*.37)));
  for(const root of roots)root.spallKey=root.id;
  for(let i=0;i<Math.round(8*force);i++){
    const pool=roots.concat(fines).sort((a,b)=>b.area-a.area);
    if(!pool.length||pool[0].area<.000052)break;
    const grain=cleave(mesh,pool[0],n,scatter,.29+.19*scatter(),.000019);
    if(!grain)break;
    grain.spallKey=pool[0].spallKey;
    fines.push(grain);
  }
  chips.push(...fines);
  // The support is on the back edge, farthest from the loose lip.
  // Its pose stays in apple coordinates across all later contacts.
  const {joint,support}=chooseSupport(mesh,members,p,v,n);
  const patch={seed,support,p:p.clone(),n,u,v,depth,field,primary,members,chips,lip,joint,
    strength:.93+random()*.13,load:0,old:0};
  for(const c of [...members,...chips])c.patch=patch;
  return patch;
}

// Choose an actual contact on the inside of the shell. Test the signed
// clearance of the moving skin-side vertices, not a spherical surrogate.
function chooseSupport(mesh,members,p,v,n){
  const points=new Map(),inner=mesh.inner.attributes;
  for(const cell of members)for(const id of cell.tris)if(!points.has(id)){
    const q=new V(),normal=new V(),tmp=new V();
    for(const [i,f] of mesh.nodes.get(id).src){
      q.addScaledVector(tmp.fromBufferAttribute(inner.position,i),f);
      normal.addScaledVector(tmp.fromBufferAttribute(inner.normal,i),f);
    }
    points.set(id,{q,normal:normal.normalize(),cell,lever:q.dot(v)});
  }
  const axis=n.clone().cross(v).normalize();
  const ordered=[...points.values()].sort((a,b)=>b.lever-a.lever);
  const angle=clamp(.062/Math.max(.135,ordered[0].lever-v.dot(p)),.13,.33);
  let support,best=-Infinity,pivot;
  const arm=new V(),cross=new V();
  const s=Math.sin(angle),k=1-Math.cos(angle);
  for(const pin of ordered){
    if(pin.lever<ordered[0].lever-.024)break;
    let lo=0;
    for(const a of ordered){
      arm.subVectors(a.q,pin.q);
      const normal=a.normal;
      const tangent=cross.crossVectors(axis,arm).dot(normal);
      const radial=axis.dot(arm)*normal.dot(axis)-arm.dot(normal);
      lo=Math.min(lo,angle*tangent,s*tangent+k*radial);
      if(lo<=best)break;
    }
    if(lo>best){best=lo;pivot=pin.q;support=pin.cell;}
    if(best>=-1e-8)break;
  }
  return {joint:{axis,angle,pivot},support};
}
