import {Line3,MathUtils,Vector3 as V} from 'three/webgpu';
import {surface} from './veins.js';
const {clamp,smoothstep}=MathUtils;

// Use the visible, unoccluded part of a shallow score. Detached plates
// leave scores on the neighbouring film. A line that hasn't reached the
// fingertip in playback yet must not bias the next crack.
export function nearbyScore(latest,contact,hit){
  if(!latest||!hit.press||hit.fromTurn||hit.foot)return;
  const age=hit.at==null||latest.hit.at==null?Infinity:Math.max(0,hit.at-latest.hit.at);
  const line=new Line3(),q=new V();
  let best;
  for(const s of latest.seams){
    if(!s.scoreOwner||s.stress<.04||!Number.isFinite(s.until)||s.begin>age)continue;
    const a=s.p.p,b=s.q.p;
    if(a.distanceToSquared(contact.p)>.12)continue;
    line.set(a,b);
    const t=clamp((age-s.begin)/Math.max(.00001,s.until-s.begin),0,1);
    line.at(Math.min(t,line.closestPointToPointParameter(contact.p,true)),q);
    const d=q.distanceTo(contact.p);
    const weight=(1-smoothstep(d,.008,.27))*(.48+.52*s.stress);
    if(weight<.02||weight<=(best?.weight??0))continue;
    const axis=b.clone().sub(a).projectOnPlane(contact.n).normalize();
    if(axis.lengthSq()<.9)continue;
    best={axis,q:q.clone(),weight,d};
  }
  return best;
}

// Sample a cross on the *unbroken* pair of skins, in physical distances.
// Invert the local metric so a 9 mm probe follows the shoulder as well
// as the belly. Clipped vertices retain this same depth field.
export function resistance(mesh,hit,contact,action,edge,scar){
  const {depth,p,n}=contact;
  const x=(hit.col-74)*Math.PI/128,y=(85-hit.row)*.017;
  const pos=(dx,dy)=>surface(mesh.nodes,x+dx,y+dy);
  const center=pos(0,0),right=pos(.01,0),up=pos(0,.01);
  const u=hit.shear.clone().projectOnPlane(n).normalize();
  if(scar){
    const sign=scar.axis.dot(u)<0?-1:1;
    u.lerp(scar.axis.clone().multiplyScalar(sign),.77*scar.weight).normalize();
  }
  const v=n.clone().cross(u).normalize();
  const dx=right&&center?right.p.sub(center.p):new V();
  const dy=up&&center?up.p.sub(center.p):new V();
  const a=dx.lengthSq(),b=dx.dot(dy),c=dy.lengthSq(),det=a*c-b*b;
  function probe(dir){
    if(det<1e-12)return [depth,depth];
    const l=dir.dot(dx),h=dir.dot(dy);
    const du=.01*(l*c-h*b)/det,dv=.01*(h*a-l*b)/det;
    return [-1,1].map(sign=>{
      let sum=0;
      for(const r of [.105,.215,.335])sum+=pos(sign*r*du,sign*r*dv)?.depth??depth;
      return sum/3;
    });
  }
  const [tail,lead]=probe(u),[left,rightSide]=probe(v);
  const mean=(tail+lead+left+rightSide+2*depth)/6;
  const spread=(Math.max(depth,tail,lead,left,rightSide)-Math.min(depth,tail,lead,left,rightSide))/mean;
  const gradient=u.clone().multiplyScalar((tail-lead)/mean).addScaledVector(v,(left-rightSide)/mean);
  const edgeWeight=edge?1-smoothstep(p.distanceTo(edge),.035,.34):0;
  const memory=Math.max(scar?.weight??0,edgeWeight);
  const contrast=clamp(spread*3.6,0,1);
  // A thin neck bordered by a thickness change favours a second front.
  // The coefficients are artistic controls, not measured sugar constants.
  const drive=.46*action.flick+.26*(action.energy-1.4)+.66*contrast+
    .9*(1-mean)+.65*memory;
  const reach=clamp((1/mean)**.44,.64,1.24);
  const steering=clamp(1.65*gradient.length(),0,.52);
  const direction=u.clone().addScaledVector(gradient.normalize(),steering).normalize();
  return {depth,mean,contrast,drive,reach,lead,tail,memory,edgeWeight,scar,direction};
}

// Compare the two *actual* clipped surfaces. Area weighting keeps
// refinement at a jagged rim from biasing the section toward that rim.
function averageDepth(mesh,cell){
  const {nodes}=mesh,{tris}=cell;
  let sum=0,area=0;
  const ab=new V(),ac=new V();
  for(let i=0;i<tris.length;i+=3){
    const a=nodes.get(tris[i]),b=nodes.get(tris[i+1]),c=nodes.get(tris[i+2]);
    const w=ab.subVectors(b.p,a.p).cross(ac.subVectors(c.p,a.p)).length();
    area+=w;sum+=(a.depth+b.depth+c.depth)*w;
  }
  return sum/(3*area);
}

export function pinned(mesh,patch,tip,repeat){
  const {profile}=patch;
  const back=averageDepth(mesh,patch.primary),end=averageDepth(mesh,tip);
  // A second blow on an already raised tip is local. Only a very
  // weak back, or a sheet between two old cracks, comes off with it.
  const strength=.46*profile.mean+.54*back+.24*(back-end)+
    .29*profile.contrast-.24*profile.edgeWeight;
  return {back,end,hold:strength>(repeat?.83:1.18)};
}

// A cross-cut can end at the old line, or travel across a thin section.
// Pick its location only after the contact footprint has been clipped.
// A cut separating an island is rejected by the mesh itself.
export function divide(mesh,patch,aim,load,repeat=false){
  const {primary,field,profile}=patch;
  if(primary.area<.043||!profile)return;
  const {mean,scar,lead,tail}=profile;
  const values=new Map();
  const along=patch.meridian||1;
  let low=Infinity,high=-Infinity;
  for(const id of primary.tris){
    if(values.has(id))continue;
    const q=mesh.nodes.get(id),{x,front}=field(q);
    const k=x*along;
    values.set(id,{k,front,q});
    low=Math.min(low,k);high=Math.max(high,k);
  }
  const length=high-low;
  if(length<.14)return;
  const target=repeat?aim:scar?.q;
  const offset=target?target.clone().sub(patch.p).dot(patch.u):0;
  const side=target&&Math.abs(offset)>.042?Math.sign(offset):
    lead>tail+.055?-1:1;
  const lean=clamp((lead-tail)*2.7/mean+patch.u.dot(aim.clone().sub(patch.p))*.9,-.53,.53);
  let anchor,cost=Infinity;
  for(const a of values.values()){
    const frac=(side>0?high-a.k:a.k-low)/length;
    if(frac<.17||frac>.54)continue;
    const near=target?a.q.p.distanceTo(target)/length:0;
    const loss=.93*a.q.depth/mean+.52*Math.abs(a.front)/length+
      Math.abs(frac-clamp(.12+.21*load,.19,.46))*.53+.85*near;
    if(loss<cost){cost=loss;anchor=a;}
  }
  if(!anchor)return;
  const at=anchor.k;
  const projection=q=>{
    const a=values.get(q.id);
    const lateral=a.front-anchor.front;
    const turn=lean*lateral+.25*lateral*Math.abs(lateral)/length;
    return side*(a.k-at-turn)+.14*(q.depth-anchor.q.depth)/mean+
      .008*Math.sin(37*lateral+9*a.k)+.003*Math.sin(106*lateral);
  };
  const min=Math.max(.008,primary.area*.085);
  return mesh.cut(primary,q=>-projection(q),min,undefined,primary.area*.49);
}
