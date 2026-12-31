import {Vector3 as V,Matrix4,BufferAttribute,BufferGeometry,MathUtils} from 'three/webgpu';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';
import {buffer} from './shell.js';
import {sector} from './skirt.js';
import {contour,edge} from './contour.js';
import {lipScores} from './lip-scores.js';
import {properties} from './dynamics.js';
import {mulberry32} from '../../../shared/random.js';

// Use the actual triangles left by the previous cuts. Partition in 3D so
// that a tear can cross the angular seam or run right up to the skewer.
const weld=i=>i%257===256?i-256:i;
const read=(p,i)=>new V().fromBufferAttribute(p,i);
const grain=new ImprovedNoise();
// Long glassy stretches, interrupted by a few short flutes. They follow
// material position, independent of the spacing/direction of mesh edges.
const nick=(x,y,z)=>Math.max(0,1-3.6*Math.abs(grain.noise(x,y,z)));
function outline(tris,possible){
  const edges=new Map();
  for(let k=0;k<tris.length;k+=3)for(let j=0;j<3;j++){
    const a=tris[k+j],b=tris[k+(j+1)%3];
    if(possible&&(possible[a]===0||possible[b]===0))continue;
    const key=edge(a,b);
    if(!edges.delete(key))edges.set(key,k+j);
  }
  return Array.from(edges.values(),i=>[tris[i],tris[i%3===2?i-2:i+1]]);
}
// Distinct islands must not tumble as one rigid body when two old holes
// divide a patch. A union is valid only across a shared edge, not a corner.
function components(tris){
  const parent=new Int32Array(tris.length/3),open=new Map();
  function root(x){
    while(x!==parent[x]){parent[x]=parent[parent[x]];x=parent[x];}
    return x;
  }
  for(let i=0;i<parent.length;i++){
    parent[i]=i;
    for(let j=0;j<3;j++){
      const a=tris[3*i+j],b=tris[3*i+(j+1)%3],key=edge(a,b),k=open.get(key);
      if(k==null)open.set(key,3*i+j);
      else{parent[root(i)]=root(Math.floor(k/3));open.delete(key);}
    }
  }
  const groups=new Map();
  for(let i=0;i<parent.length;i++){
    const k=root(i);
    if(!groups.has(k))groups.set(k,{tris:[],rim:[]});
    groups.get(k).tris.push(tris[3*i],tris[3*i+1],tris[3*i+2]);
  }
  for(const ij of open.values()){
    const i=Math.floor(ij/3);
    groups.get(root(i)).rim.push([tris[ij],tris[3*i+(ij%3+1)%3]]);
  }
  return [...groups.values()].sort((a,b)=>b.tris.length-a.tris.length);
}

// Subdivide only connected sheets. Cut along their longest projected
// span, bending the fracture line through the existing triangulation.
// All children retain their real inner face. The cut wall of one is
// the matching wall of its neighbour, so there is no missing material.
function* splinters(piece,sheet,rnd,depth=0){
  const {point}=sheet;
  const {tris}=piece;
  if(tris.length<48||depth>5){yield piece;return;}
  const delta=new V(),u=new V(),v=new V(),n=new V();
  let area=0,far=point(tris[0]),span=0;
  for(let pass=0;pass<2;pass++){
    const origin=far;
    span=0;
    for(const i of tris){
      const p=point(i),d=p.distanceToSquared(origin);
      if(d>span){span=d;far=p;}
    }
    u.subVectors(far,origin).normalize();
  }
  if(span<.255){yield piece;return;}
  for(let i=0;i<tris.length;i+=3){
    const a=point(tris[i]),b=point(tris[i+1]),c=point(tris[i+2]);
    delta.subVectors(b,a).cross(v.subVectors(c,a));
    n.add(delta);area+=delta.length()*.5;
  }
  // A fingertip pulls on whole arcs. Only split unusually long sheets
  // that wrap far enough around the apple to catch on the next arc.
  if(area<.112||area<.214+rnd()*.088&&span<.585){yield piece;return;}
  n.normalize();v.crossVectors(n,u).normalize();
  u.applyAxisAngle(n,(rnd()-.5)*.84);
  const phase=rnd()*6.28;
  const score=p=>u.dot(p)+.012*Math.abs(Math.sin(17*v.dot(p)+phase))+
    .009*nick(9*p.x,9*p.y,9*p.z+phase);
  const values=new Map();
  let lo=Infinity,hi=-Infinity;
  for(const id of tris)if(!values.has(id)){
    const d=score(point(id));values.set(id,d);lo=Math.min(lo,d);hi=Math.max(hi,d);
  }
  const cut=lo+(hi-lo)*(.17+.54*rnd());
  const halves=cleave(piece,sheet,values,cut);
  if(halves.some(h=>h.length<6)){yield piece;return;}
  for(const h of halves)for(const p of components(h))yield* splinters(p,sheet,rnd,depth+1);
}

function cleave(piece,sheet,values,cut){
  const {tris}=piece,halves=[[],[]];
  const rim=new Set(piece.rim.map(([a,b])=>edge(a,b)));
  const split=sheet.splitter((a,b)=>(cut-values.get(a))/(values.get(b)-values.get(a)),(a,b,k)=>rim.has(k));
  const side=a=>halves[+(values.get(a)>cut)];
  for(let i=0;i<tris.length;i+=3){
    const a=tris[i],b=tris[i+1],c=tris[i+2];
    split(a,b,c,side(a),side(b),side(c));
  }
  return halves;
}

// The loaded end can split off a narrow wedge BEFORE the back of
// the sheet lets go. Both pieces inherit the real, curved inner skin.
function splinterTip(piece,sheet,hit,force,rnd){
  const {point}=sheet,{tris,rim}=piece;
  if(tris.length<450||!rim.length)return;
  let root,best=Infinity;
  const center=new V(),delta=new V();
  for(const id of tris)center.add(point(id));
  center.divideScalar(tris.length);
  for(const [a] of rim){
    const v=sheet.nodes.get(a);
    if(!v?.n||v.p.y>.59)continue;
    delta.subVectors(v.p,hit.p);
    const score=delta.lengthSq()-.095*delta.dot(hit.shear)+.022*v.depth;
    if(score<best){root=v;best=score;}
  }
  if(!root)return;
  const u=center.sub(root.p).projectOnPlane(root.n);
  if(u.lengthSq()<.0064)return;
  u.normalize();
  const v=new V().crossVectors(u,root.n).normalize();
  if(v.dot(hit.shear)<0)v.negate();
  const depth=MathUtils.clamp((.036+.031*rnd())*Math.sqrt(force/root.depth),.029,.091);
  const slope=.22+.16*rnd(),values=new Map();
  for(const i of tris)if(!values.has(i)){
    delta.subVectors(point(i),root.p);
    const x=u.dot(delta),y=v.dot(delta);
    // One side follows a long shallow arc, the other breaks abruptly.
    values.set(i,Math.max(x+(y<0?-.94*y:slope*y)+.006*Math.abs(Math.sin(42*y)),
      delta.length()-.104));
  }
  const [tip,back]=cleave(piece,sheet,values,depth);
  if(tip.length<33||tip.length>tris.length*.21)return;
  const small=components(tip),large=components(back);
  if(small.length!==1||large.length!==1)return;
  small[0].shiver=true;
  return [small[0],large[0]];
}

// Give the flat pool a separate inner core and irregular outer arcs.
// Keep the fold paired across its full depth, even on the smallest arc.
function launchDelay(part){
  const jitter=.5+.5*Math.sin(part.id*27.396);
  return part.brim?.009+.009*jitter:part.haunch?.039+.011*jitter:.059+.014*jitter;
}
function divideFoot(tris,j){
  const bins=new Map();
  for(let i=0;i<tris.length;i+=3){
    const a=tris[i],b=tris[i+1],c=tris[i+2];
    const col=Math.max(a%257,b%257,c%257);
    const x=col-32*j;
    const row=Math.min(Math.floor(a/257),Math.floor(b/257),Math.floor(c/257));
    const seam=184+Math.round(1.2*Math.sin(col*.18));
    const band=row<179?0:row<seam?1:2;
    // Oblique fractures cross the thickness of the pool. Do not leave
    // a picket of equal-height radial rectangles around the fruit.
    const u=(row-164)/15,sign=j%2?-1:1;
    const warp=1.1*Math.sin(row*.24+j)+.62*Math.sin(row*.51);
    const first=Math.round(8+(j*3)%5+u*sign*5.6+warp);
    const last=Math.round(20+(j*2)%5+u*(j%3===0?-4.5:4.7)-warp);
    const key=band===0?Number(x>(first+last)*.5):band===1?2:3;
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(a,b,c);
  }
  return bins.values();
}

// Reuse original pairs and interpolate only points introduced by the
// preceding strikes. Each cut stores separate normals on its inner lip.
function buildPanel(net,tris,id,base=false,boundary=outline(tris)){
  const {inner,outer,nodes}=net;
  const n=tris.length,rim=boundary.length,index=new Map();
  for(const k of tris)if(!index.has(k))index.set(k,2*index.size);
  const skin=2*index.size,total=skin+4*rim;
  const pos=new Float32Array(total*3),norm=new Float32Array(total*3),uv=new Float32Array(total*2);
  const marks=new Float32Array(total),depth=new Float32Array(total);
  const ix=new Uint32Array(n*2+6*rim);
  const center=new V(),normal=new V(),p=new V(),q=new V(),a=new V(),b=new V(),c=new V();
  const read=(i,to)=>to.fromArray(pos,3*i);
  for(const [k,i] of index){
    const split=k>=outer.attributes.position.count?nodes.get(k).src:null;
    for(let side=0;side<2;side++){
      const attr=(side?inner:outer).attributes,j=i+side;
      if(split){
        p.setScalar(0);q.setScalar(0);
        for(const [v,f] of split){
          p.addScaledVector(a.fromBufferAttribute(attr.position,v),f);
          q.addScaledVector(b.fromBufferAttribute(attr.normal,v),f);
          uv[2*j]+=attr.uv.getX(v)*f;uv[2*j+1]+=attr.uv.getY(v)*f;
        }
      }else{
        p.fromBufferAttribute(attr.position,k);q.fromBufferAttribute(attr.normal,k);
        uv[j*2]=attr.uv.getX(k);uv[j*2+1]=attr.uv.getY(k);
      }
      if(!side){center.add(p);normal.add(q);}else q.negate();
      p.toArray(pos,j*3);q.normalize().toArray(norm,j*3);
    }
    depth[i]=depth[i+1]=38*read(i,a).distanceTo(read(i+1,b));
  }
  center.divideScalar(index.size);normal.normalize();
  let area=0,radius=0;
  for(let i=0;i<skin;i++)radius=Math.max(radius,read(i,a).distanceTo(center));
  for(let k=0;k<n;k+=3){
    const i=index.get(tris[k]),j=index.get(tris[k+1]),l=index.get(tris[k+2]);
    ix[k]=i;ix[k+1]=j;ix[k+2]=l;
    ix[n+k]=l+1;ix[n+k+1]=j+1;ix[n+k+2]=i+1;
    read(i,a);area+=.5*read(j,b).sub(a).cross(read(l,c).sub(a)).length();
  }
  // Share the bevel along each uninterrupted stretch, leaving real corners.
  const sum=new Map(),faces=[];
  for(const [u,v] of boundary){
    const i=index.get(u),j=index.get(v);
    read(j,a);const N=read(i,b).sub(a).cross(read(i+1,c).sub(a)).normalize();
    for(const k of [i,j]){
      const acc=sum.get(k)??new V();sum.set(k,acc.add(N));
    }
    faces.push(N.clone());
  }
  for(const s of sum.values())s.normalize();
  for(let l=0;l<rim;l++){
    const [u,v]=boundary[l],i=index.get(u),j=index.get(v),k=skin+4*l;
    const nx=faces[l];
    for(const [h,z] of [j,i,i+1,j+1].entries()){
      const m=k+h,f=sum.get(z&~1);
      p.fromArray(pos,z*3).toArray(pos,m*3);
      q.copy(nx).lerp(f,f.dot(nx)>.46?.79:.12).normalize().toArray(norm,m*3);
      uv[2*m]=h%2;uv[2*m+1]=+(h>=2);
      depth[m]=depth[z];marks[m]=.23+.16*Math.sin(89*p.x+61*p.y-54*p.z);
    }
    // The mate uses the identical diagonal with the opposite winding.
    ix.set(u<v?[k,k+1,k+2,k,k+2,k+3]:[k,k+1,k+3,k+1,k+2,k+3],2*n+6*l);
  }
  const geometry=new BufferGeometry();
  for(const [attr,value,size] of [['position',pos,3],['normal',norm,3],['uv',uv,2],['filmMM',depth,1],['bruise',marks,1]])
    geometry.setAttribute(attr,new BufferAttribute(value,size));
  geometry.setIndex(new BufferAttribute(ix,1));geometry.addGroup(0,n,0);geometry.addGroup(n,n,1);
  if(rim)geometry.addGroup(2*n,6*rim,2);
  if(base)normal.set(center.x+.037,0,center.z-.009).normalize();
  return {id,surfaces:[tris],boundary,geometry,center,normal,radius,area,base,supportFloats:3*skin};
}

// The top and underside of the protruding brim are paired separately.
// The core ends at their common interface, preserving all inner vertices.
function baseNet(net){
  const outer=net.outer.clone(),p=outer.attributes.position;
  for(let j=0;j<=256;j++){
    const a=read(p,154*257+j),b=read(p,179*257+j);
    for(let r=155;r<179;r++){
      const v=a.clone().lerp(b,(r-154)/25);
      p.setXYZ(257*r+j,v.x,v.y,v.z);
    }
  }
  // These vertices are now a mating cut across the inside of the pool.
  // The normals on the original rolled outside curl around twice here.
  outer.computeVertexNormals();
  return {...net,outer};
}

export function* prepareShell(net,lost){
  // Yield between bounded jobs. The live view can keep simulating the
  // shards from the previous touch until the user asks to pull.
  const sheet=contour(net),{nodes,point}=sheet;
  const {outer}=net,limit=outer.attributes.position.count;
  net={...net,nodes};
  let serial=700000;
  const zones=[],bases=[],scored=[];
  // A plate spanning the skewer would hook around it. Split the well
  // radially so each portion has a free direction of withdrawal.
  const crown=Array.from({length:6},()=>({tris:[],parts:[],crown:true}));
  const N=58;
  for(let j=0;j<N;j++){
    const y=1-(2*j+1)/N,r=Math.sqrt(1-y*y),phi=j*2.399963;
    const bias=.011*Math.sin(j*17.17)+.006*Math.sin(j*31.3);
    zones.push({dir:new V(r*Math.cos(phi),y,r*Math.sin(phi)),bias,tris:[],parts:[]});
  }
  for(let j=0;j<8;j++)bases.push({tris:[],parts:[],base:true,cuts:[]});
  // Keep the broad turns of the existing tear. Interpolate the difference
  // of the two competing scores ON the triangle rather than snapping
  // the whole triangle to whichever side contains its centre.
  function zone(x,y,z){
    const neck=Math.min(y-.45,.32-Math.hypot(x,z));
    if(neck>0){
      const sector=(Math.atan2(z,x)+.18*Math.sin(10*Math.hypot(x,z)))*3/Math.PI;
      return {best:crown[(Math.floor(sector)+6)%6],sector,neck};
    }
    const chip=nick(7*x+5,8*y,8*z);
    // Sparse changes of direction in the material, not a repeating
    // perturbation on every edge. Long stretches can remain intact.
    const fold=Math.max(0,1-2.8*Math.abs(Math.sin(12*x-7*y+5*z+
      2.7*grain.noise(2*x,3*y,2*z))));
    const u=x+.041*Math.sin(y*13+z*4)+.045*(Math.abs(grain.noise(4*x,4*y,5*z))-.26)
      +.029*chip*Math.sin(19*z-12*y)+.064*fold*Math.sin(13*z-8*y);
    const v=y*1.21+.035*Math.sin(z*14-x*7)+.048*(Math.abs(grain.noise(6*z,4*x,5*y+9))-.26)
      +.034*chip*Math.cos(15*x+13*z)+.078*fold*Math.sin(9*x+6*z);
    const w=z+.032*Math.sin(x*11+y*12)+.022*chip*Math.sin(12*x+23*y)+.026*fold*Math.sin(15*y);
    let best,score=-Infinity;
    for(const q of zones){
      const d=q.dir.x*u+q.dir.y*v+q.dir.z*w+q.bias;
      if(d>score){best=q;score=d;}
    }
    return {best,u,v,w,neck};
  }
  const field=[];
  function region(i){
    if(!field[i]){
      const p=point(i);
      field[i]=zone(p.x,p.y,p.z);
    }
    return field[i].best.tris;
  }
  function fraction(a,b){
    const A=field[a],B=field[b];
    if(A.best.crown!==B.best.crown)return A.neck/(A.neck-B.neck);
    if(A.best.crown){
      const d=B.sector-A.sector;
      const step=d-6*Math.round(d/6);
      const seam=step<0?Math.floor(A.sector):Math.ceil(A.sector);
      return MathUtils.clamp((seam-A.sector)/step,0,1);
    }
    const l=A.best.dir,r=B.best.dir;
    const diff=q=>(l.x-r.x)*q.u+(l.y-r.y)*q.v+(l.z-r.z)*q.w+A.best.bias-B.best.bias;
    const s=diff(A);
    return s/(s-diff(B));
  }
  const split=sheet.splitter(fraction,(a,b,k)=>net.edges.has(k)||
    Math.floor(a/257)===149&&Math.floor(b/257)===149);
  // Flag only original grid points whose incident faces can disagree.
  // Old cuts and newly interpolated indices beyond this mask are always
  // eligible, as are the skewer well and the rolled base interface.
  const possible=new Uint8Array(limit+net.crossings);
  possible.fill(1,0,6*257);possible.fill(1,149*257);
  for(const {a,b} of net.edges.values())possible[a]=possible[b]=1;
  function* assign(tris,rest=false){
    for(let k=0;k<tris.length;k+=3){
      if(k&&k%9000===0)yield;
      let a=tris[k],b=tris[k+1],c=tris[k+2];
      const base=rest&&Math.min(a,b,c)>=149*257;
      const col=Math.min(a%257,b%257,c%257);
      if(rest){a=weld(a);b=weld(b);c=weld(c);}
      if(base){bases[col>>5].tris.push(a,b,c);continue;}
      const A=region(a),B=region(b),C=region(c);
      if(A===B&&B===C)A.push(a,b,c);
      else{
        possible[a]=possible[b]=possible[c]=1;
        split(a,b,c,A,B,C);
      }
    }
  }
  yield* assign(net.rest,true);
  // Do not draw a new partition across the plates already scored by
  // the user. Give each pinned group its own selectable zone. Reuse
  // the same hinge for handoff to the free body, even after a drag.
  for(const c of net.cells){
    if(lost.has(c.id))continue;
    const held=net.states[c.id];
    if(!held?.attached){yield* assign(c.tris);continue;}
    if(c.id!==held.id)continue;
    const tris=held.members.flatMap(id=>net.cells[id].tris);
    const part=buildPanel(net,tris,serial++);
    part.pin=held;
    scored.push({parts:[part],tris});
  }
  // The thin residue is the complementary wedge of a previously split
  // flake. Keep the exact local split depth even after many other hits.
  for(const id of net.residues){
    const c=net.cells[id],tris=c.tris;
    const p=buffer(net,{id,residue:true,spall:true,surfaces:[tris],boundary:outline(tris),area:c.area});
    const g=p.geometry;
    g.setAttribute('bruise',new BufferAttribute(new Float32Array(g.attributes.position.count),1));
    p.id=serial++;p.residue=false;p.spall=false;p.fleck=true;
    zone(...p.center.toArray()).best.parts.push(p);
  }
  for(const q of [...zones,...crown])if(q.tris.length){
    // While held, show only the existing boundary. Work on the smaller
    // fracture graph just before this particular area starts moving.
    const plate=buildPanel(net,q.tris,serial++,false,outline(q.tris,possible));
    plate.crown=!!q.crown;plate.unbroken=true;
    q.parts.push(plate);
    yield;
  }
  const core=baseNet(net);
  for(let col=0;col<256;col++){
    const from=net.skirtState?.cut[col]??166;
    if(from>154)bases[col>>5].cuts.push({col,from,to:154});
  }
  for(const q of bases){
    const j=bases.indexOf(q);
    for(const tris of divideFoot(q.tris,j)){
      const body=buildPanel(core,tris,serial++,true);
      body.haunch=Math.min(...tris)<179*257;
      q.parts.push(body);
    }
    const release=q.parts.filter(p=>p.haunch).sort((a,b)=>launchDelay(a)-launchDelay(b))[0];
    release.sector=j;release.outer=outer;
    if(q.cuts.length){
      const runs=[];
      for(const strip of q.cuts){
        if(runs.at(-1)?.at(-1).col!==strip.col-1||runs.at(-1).length>=14+(j+runs.length*3)%6)runs.push([]);
        runs.at(-1).push(strip);
      }
      for(const run of runs){
        const rim=sector(outer,run,serial++);
        delete rim.foot;rim.base=true;rim.brim=true;
        q.parts.push(rim);
      }
    }
    yield;
  }
  const remaining=new Set([...zones,...crown,...scored,...bases].filter(q=>q.parts.length));
  let area=0;
  let planMass=0;
  const owners=new Map();
  for(const q of remaining){q.links=new Set();q.key=q.parts[0].id;}
  for(const q of remaining){
    for(const piece of q.parts){
      piece.zone=q.key;
      if(piece.pin){
        const {joint:{pivot,axis,angle},to}=piece.pin;
        const m=new Matrix4().makeRotationAxis(axis,angle*to);
        m.setPosition(pivot.clone().sub(pivot.clone().applyMatrix4(m)));
        piece.raised={...piece,geometry:piece.geometry.clone().applyMatrix4(m),
          center:piece.center.clone().applyMatrix4(m),normal:piece.normal.clone().transformDirection(m)};
      }
      piece.measured=properties(piece.geometry,1.49);
      planMass+=piece.measured.mass;
      // Only two unlifted mates can hide each other's cut walls. Pins,
      // earlier holes and the underside of the pool stay fully drawn.
      if(piece.unbroken)piece.cover=new Uint32Array(piece.boundary.length);
      for(let i=0;i<piece.boundary.length;i++){
        const [a,b]=piece.boundary[i],k=edge(a,b),o=owners.get(k);
        if(o&&o.zone!==q){
          o.zone.links.add(q);q.links.add(o.zone);
          if(piece.cover&&o.cover){
            piece.cover[i]=o.zone.key;o.cover[o.i]=q.key;
          }
        }else owners.set(k,{zone:q,cover:piece.cover,i});
      }
    }
    if(q.base){
      const j=bases.indexOf(q);
      q.links.add(bases[(j+1)%8]);q.links.add(bases[(j+7)%8]);
    }
    const lead=q.parts.reduce((a,b)=>a.area>b.area?a:b);
    q.center=lead.center;q.normal=lead.normal;
    q.area=q.parts.reduce((v,p)=>v+p.area,0);
    area+=q.area;
    q.samples=[];
    for(let k=0;k<q.tris.length;k+=12)q.samples.push(point(q.tris[k]));
    for(const p of q.parts)q.samples.push(p.center);
    yield;
  }
  const initial=area;
  function nearest(p,all=true){
    let best,d=Infinity;
    for(const q of remaining){
      if(!all&&q.base)continue;
      for(const v of q.samples){
        const score=v.distanceToSquared(p);
        if(score<d){best=q;d=score;}
      }
    }
    return {best,d};
  }
  const scores=lipScores(nodes);
  function* releaseParts(z,hit,force,order){
    // Use a separate stream for the local chip so it cannot alter the
    // main split of the same sheet.
    const rnd=mulberry32(7731+z.key*19);
    const chip=mulberry32(8961+z.key*79);
    const load=force*(hit.drag?.67:1);
    let canChip=!z.crown&&load>=.85&&(!order||order===1&&load>1.4&&chip()<.28)
      &&chip()<Math.min(.92,.57*load);
    for(const surface of z.parts){
      if(!surface.unbroken){yield surface;continue;}
      for(const island of components(z.tris))for(const piece of splinters(island,sheet,rnd)){
        const pair=canChip&&splinterTip(piece,sheet,hit,force,chip);
        if(pair)canChip=false;
        for(const {tris,rim,shiver} of pair||[piece]){
          const part=buildPanel(net,tris,serial++,false,rim);
          part.zone=z.key;part.crown=!!z.crown;
          if(shiver)part.shiver=true;
          if(part.area<.0022)part.fleck=true;
          part.measured=properties(part.geometry,1.49);
          yield part;
        }
      }
    }
  }
  function localDepth(zone,point){
    const panel=zone.parts.find(p=>p.unbroken);
    if(!panel)return 1;
    const {position,filmMM}=panel.geometry.attributes;
    const n=panel.supportFloats/6,stride=Math.max(1,Math.floor(n/48));
    const at=new V();
    let sum=0,weights=0;
    for(let i=0;i<n;i+=stride){
      const d=at.fromBufferAttribute(position,i*2).distanceToSquared(point);
      const w=1/(.008+d);
      sum+=w*filmMM.getX(i*2);weights+=w;
    }
    return sum/weights;
  }
  function pull(hit,force){
    if(!remaining.size)return;
    const q=hit.zone!=null?[...remaining].find(z=>z.key===hit.zone):
      nearest(hit.p,!hit.assist).best??nearest(hit.p).best;
    if(!q)return;
    // A deliberate stroke follows the fingertip. A tap may also release
    // adjoining plates but must not jump an opening in the coating.
    const single=hit.drag||force<.85||!hit.assist&&(q.parts[0].pin||q.base);
    const batch=[q];
    // A scored flank can follow a pull. On a fresh or thick back the
    // stress can run ahead, while the next panel stays put.
    const weakened=scores.touches(q);
    const depth=localDepth(q,hit.p);
    const overload=force/Math.sqrt(MathUtils.clamp(depth,.65,1.8));
    const take=single?1:q.base||q.crown?(hit.assist&&force>=1.4?3:2):
      weakened&&overload>1.48&&hit.assist?3:weakened||overload>1.72?2:1;
    const score=a=>a.center.distanceToSquared(hit.p)-.19*a.center.clone().sub(hit.p).dot(hit.shear);
    while(batch.length<take){
      const candidates=[...remaining].filter(a=>a.base===q.base&&!batch.includes(a)&&batch.some(b=>b.links.has(a)));
      candidates.sort((a,b)=>score(a)-score(b));
      const next=candidates[0];
      if(!next)break;
      batch.push(next);
    }
    const parts=[],seams=[],seen=new Set();
    for(const [order,z] of batch.entries()){
      remaining.delete(z);area-=z.area;
      for(const part of releaseParts(z,hit,force,order)){
        const n=part.normal,axis=new V(n.z,0,-n.x).normalize();
        // Let the exterior lip escape first. A deeper block released in
        // the same tick would jam under the rim and remain standing.
        const start=(part.base?launchDelay(part):part.fleck?.008:.019)+order*.021;
        const item={...part,planMass,geometry:part.geometry.clone(),start,axis,origin:q.center,
          kind:part.fleck?'dust':part.base?'rim':part.area<.029?'flake':'wing',strip:true};
        if(part.shiver){
          item.start=.026+.018*order+.009*Math.min(1,part.area/.012);
          item.kind='flake';
        }else if(part.pin){
          item.joint=part.pin.joint;item.liftAt=.003+.014*order;
          item.meridian=part.pin.meridian;
          if(item.meridian)item.peel=true;
          item.from=part.pin.to;item.to=1;item.start=item.liftAt+.062;
          item.kind='plate';
        }else if(!part.fleck&&!part.base&&!part.crown&&part.area>.003){
          // A brittle sheet turns about the far lip before coming free.
          // The last attached pose is also the initial free rigid pose.
          const pull=hit.p.clone().sub(part.center).projectOnPlane(n);
          if(pull.lengthSq()<.001)pull.copy(hit.shear).projectOnPlane(n);
          if(pull.lengthSq()<.001)pull.copy(axis);
          pull.normalize();
          let edge=Infinity;
          const pivot=part.center.clone(),v=new V(),p=part.geometry.attributes.position;
          for(let i=0;i<p.count;i+=2){
            const d=v.fromBufferAttribute(p,i).dot(pull);
            if(d<edge){edge=d;pivot.copy(v);}
          }
          const angle=MathUtils.clamp(.104/Math.max(.2,part.radius*2),.12,.29);
          item.joint={pivot,axis:pull.cross(n).normalize(),angle};
          const arrival=Math.min(.024,.036*part.center.distanceTo(hit.p));
          const lag=MathUtils.clamp(.004*Math.sqrt(part.area*100)+.006*(1.5-force),.003,.023);
          item.liftAt=.014+arrival+lag+.021*order;item.from=0;item.to=1;
          item.start=item.liftAt+.055;
        }
        parts.push(item);
        if(part.fleck)continue;
        for(const [a,b] of part.boundary){
          if(a<limit&&!nodes.has(a)||b<limit&&!nodes.has(b))continue;
          const key=edge(a,b);
          if(seen.has(key))continue;
          seen.add(key);
          const A=nodes.get(a).p,B=nodes.get(b).p;
          const old=scores.has(key);
          const time=p=>old?-.1:.002+order*.012+Math.min(.057,p.distanceTo(hit.p)*.095);
          const facing=A.clone().sub(part.center).dot(hit.shear)/Math.max(.01,part.radius);
          const bright=MathUtils.clamp(.49+.46*facing+.18*Math.sin(26*A.y+14*A.z),.13,.97);
          seams.push({a,b,type:part.shiver||bright<.59?'branch':'main',
            begin:time(A),until:time(B),end:item.liftAt!=null?item.liftAt+.022:item.start,was:0,
            stress:part.shiver?.79:bright});
        }
        if(part.seams)seams.push(...part.seams);
      }
    }
    const left=[...remaining];
    const cracks=scores(batch,remaining,hit,force,seams);
    if(q.base&&!left.some(z=>z.base))parts[0].lastBase=true;
    if(!left.length){
      // Close the mass balance on the largest body, never on a dust grain.
      parts.sort((a,b)=>a.area-b.area);
      parts.at(-1).lastSugar=true;
    }
    const held=left.flatMap(z=>z.parts.map(p=>p.raised??p));
    return {strip:true,held,parts,nodes,seams,states:parts,rim:[],hit,crossings:sheet.crossings,
      stats:{plates:parts.length,strip:true,remaining:left.length,foot:q.base,seams:seams.length,
        ...cracks,shivers:parts.filter(p=>p.shiver).length,
        zones:batch.map(b=>b.key),tint:left.length?Math.sqrt(Math.max(0,area/initial)):0}};
  }
  return {pull,nearest,get left(){return remaining.size;},get fraction(){return remaining.size?MathUtils.clamp(area/initial,0,1):0;}};
}
