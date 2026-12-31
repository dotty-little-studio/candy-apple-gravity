import {Vector3 as V,Triangle,BufferGeometry,Float32BufferAttribute,MathUtils} from 'three/webgpu';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';
import {mulberry32} from '../../../shared/random.js';

// At the foot the outside rolls back underneath the apple. Sweep a
// meridian *from one outer face to the other* instead of using an apple
// vertex with the same latitude. The original strip 166 -> 167 bridges
// the two faces. Every other triangle retains the input diagonal.
const roughness=new ImprovedNoise();
const wrap=x=>(x+256)%256, index=(c,r)=>257*r+wrap(c);
const end=166,limit=154;
const mirrored=r=>333-r;
export function sector(outer,cuts,id,cap=false){
  const {position,normal,uv}=outer.attributes;
  const coords=[],normals=[],tex=[],thickness=[],bruise=[],front=[],back=[],walls=[];
  const cache=new Map(),outline=new Map(),center=new V(),radial=new V();
  const at=i=>new V().fromBufferAttribute(position,i);
  function add(v,n,u,t,h,d){
    coords.push(...v.toArray());normals.push(...n.toArray());tex.push(u,t);thickness.push(h);bruise.push(d);
    return thickness.length-1;
  }
  function slot(c,r){
    const i=index(c,r),k=index(c,mirrored(r));
    if(cache.has(i))return cache.get(i);
    const a=at(i),b=at(k),h=38*a.distanceTo(b);
    const v=add(a,new V().fromBufferAttribute(normal,i),uv.getX(i),uv.getY(i),h,0);
    add(b,new V().fromBufferAttribute(normal,k),uv.getX(k),uv.getY(k),h,0);
    center.add(a).add(b);cache.set(i,v);return v;
  }
  const boundary=(a,b)=>{
    if(!outline.delete(b+','+a))outline.set(a+','+b,[a,b]);
  };
  for(const {col,from,to} of cuts)for(let j=to;j<from;j++){
    const a=slot(col,j),b=slot(col+1,j),c=slot(col,j+1),d=slot(col+1,j+1);
    front.push(b,a,d,a,c,d);
    back.push(d+1,c+1,b+1,c+1,a+1,b+1);
    boundary(b,a);boundary(a,c);boundary(c,d);boundary(d,b);
  }
  const points=thickness.length;
  center.divideScalar(points);
  radial.set(center.x+.037,0,center.z-.009).normalize();
  let radius=0;
  const read=i=>new V().fromArray(coords,i*3);
  // Anchor each ridge in the original sugar, regardless of when the
  // opposing piece was chipped. A shared angular drift is stronger than
  // radial drift, as adjacent strips taper tightly near the rolled lip.
  const profiles=new Map(),faces=[],seams=[];
  for(const [i,k] of cache){
    const a=read(k),b=read(k+1),r=Math.floor(i/257),h=thickness[k];
    const ridge={i,lip:r===end,nodes:[]};
    profiles.set(k,ridge);
    const er=new V(a.x+.037,0,a.z-.009).normalize(),et=new V(er.z,0,-er.x);
    const field=(v,f,z)=>roughness.noise(f*v.x+11.72,z+v.y*f,f*v.z-4.91);
    const point=(t,p)=>ridge.nodes.push({t,p,h,adj:[],grain:MathUtils.clamp(.39+.6*field(p,38,27),.04,.83)});
    point(0,a);
    if(!ridge.lip){
      const n=h>2.25?2:1;
      for(let j=1;j<=n;j++){
        const t=j/(n+1)+.19*field(a,29,5*j);
        const p=a.clone().lerp(b,t),amp=Math.min(.023,h*.006)*Math.sin(t*Math.PI);
        const slide=field(p,12,7)+.22*field(p,37,15);
        const across=field(p,14,12)+.17*field(p,43,36);
        p.addScaledVector(et,amp*slide).addScaledVector(er,amp*.61*across);
        point(t,p);
      }
    }
    point(1,b);
  }
  for(const [u,v] of outline.values()){
    const left=profiles.get(u),right=profiles.get(v);
    if(left.lip&&right.lip){
      if(cap)continue;
      // Exact outside strip, including the diagonal of the unbroken rim.
      const [A,B,C,D]=[u,v,u+1,v+1].map(i=>add(read(i),new V().fromArray(normals,i*3),+(i===v||i===v+1),i%2,thickness[i],0));
      walls.push(B,A,D,A,C,D);
      continue;
    }
    const point=i=>({p:read(i),n:new V().fromArray(normals,i*3)});
    seams.push({p:point(u),q:point(v),type:'main',begin:.001,end:.032,stress:.92,was:0});
    // Advance the same endpoint on both sides of every fracture. Preserve
    // the original two endpoints where it meets the uncut lip.
    const A=left.nodes,B=right.nodes;
    let l=0,r=0;
    while(l+1<A.length||r+1<B.length){
      const a=A[l],b=B[r],x=A[l+1]?.t??2,y=B[r+1]?.t??2;
      const next=x<y||x===y&&left.i<right.i?A[++l]:B[++r];
      const tri=cap?[a,b,next]:[b,a,next];
      const normal=Triangle.getNormal(...tri.map(s=>s.p),new V());
      const face={tri,normal,left:A};
      for(const q of tri)q.adj.push(normal);
      faces.push(face);
    }
  }
  // Smooth the grid steps locally, retaining the small folds and sharp
  // corners. Do not interpolate through a concave turn onto its far side.
  for(const {tri,normal,left} of faces)for(const q of tri){
    const sum=new V();
    for(const n of q.adj)if(n.dot(normal)>-.14)sum.add(n);
    const n=sum.normalize().lerp(normal,.11+.19*q.grain).normalize();
    walls.push(add(q.p,n,+!left.includes(q),q.t,q.h,q.grain));
  }
  const g=new BufferGeometry();
  for(const [key,data,n] of [['position',coords,3],['normal',normals,3],['uv',tex,2],['filmMM',thickness,1],['bruise',bruise,1]])
    g.setAttribute(key,new Float32BufferAttribute(data,n));
  if(cap){
    g.setIndex(walls);
    return g;
  }
  let area=0;
  for(let j=0;j<points;j++)radius=Math.max(radius,read(j).distanceTo(center));
  for(let j=0;j<front.length;j+=3)
    area+=new Triangle(read(front[j]),read(front[j+1]),read(front[j+2])).getArea();
  g.setIndex([...front,...back,...walls]);
  g.addGroup(0,front.length,0);g.addGroup(front.length,back.length,1);
  g.addGroup(front.length+back.length,walls.length,2);
  return {id,center,normal:radial,radius,area,geometry:g,foot:cuts,outer,seams,kind:'rim',
    origin:center,axis:new V(radial.z,0,-radial.x),boundary:[],start:.032};
}

export function skirt(outer){
  const remaining=new Uint8Array(256),strain=new Float32Array(256);
  let serial=0,chipped=false;
  function reset(){remaining.fill(end);strain.fill(0);serial=0;chipped=false;}
  reset();
  function strike(hit,force,seed){
    const col=wrap(Math.floor(hit.col));
    let c=col;
    for(let d=1;d<=9&&remaining[c]<=limit;d++){
      for(const sign of [-1,1])if(remaining[wrap(col+d*sign)]>limit){c=wrap(col+d*sign);break;}
    }
    if(remaining[c]<=limit)return {seams:[],plates:[]};
    const rng=mulberry32(seed+967*c);
    const size=Math.round(2+force*2.7+3*rng());
    const seams=[],plates=[];
    const p=i=>({p:new V().fromBufferAttribute(outer.attributes.position,i),n:new V().fromBufferAttribute(outer.attributes.normal,i)});
    const width=p(index(c,160)).p.distanceTo(p(index(c,173)).p)*38;
    const strength=MathUtils.clamp(width/3.6,.85,1.32);
    for(let d=-size;d<=size;d++){
      const i=wrap(c+d);
      strain[i]+=hit.press?(.77+.27*Math.max(0,force-.54)+.45*(hit.flick??0)
        +Math.max(0,force-1.24)*1.44)*(1-.12*Math.abs(d)/size):
        force**1.65*(1-.48*Math.abs(d)/size)/strength;
    }
    if(strain[c]<1.34){
      for(let i=-size;i<size;i++){
        const r=161+Math.round(Math.sin((i+c)*.55));
        const u=index(c+i,r),v=index(c+i+1,161+Math.round(Math.sin((i+c+1)*.55)));
        seams.push({p:p(u),q:p(v),type:'branch',stress:Math.min(1,strain[c]),was:0,begin:0,end:8});
      }
      return {seams,plates};
    }
    const depth=Math.round(3+2.1*force+2*rng());
    // A short, oblique crack peels off ahead of the heavier shoulder.
    // Divide the actual paired strips, including the thin outermost curl.
    const lean=(rng()>.5?1:-1)*(.38+.48*rng());
    const divide=Math.round(-size*(.18+rng()*.44));
    const field=new Map();
    for(let d=-size;d<=size;d++){
      const col=wrap(c+d),from=remaining[col];
      const to=Math.max(limit,from-Math.max(2,Math.round(depth*(1-.48*Math.abs(d)/size)+1.36*Math.sin((col+c)*.68))));
      if(to>=from)continue;
      for(let j=to;j<from;j++){
        const side=d+(j-162)*lean+.56*Math.sin(.95*j+.34*col);
        const group=hit.press?force<.85?0:side<divide?0:side>.66*size&&force>1.33?2:1:j>=164&&d< -size+3?3:
          j>=163&&d>size-4?4:
          side<divide?0:side<.57*size?1:2;
        field.set(d*100+j,{col,from:j+1,to:j,group});
      }
      remaining[col]=to;strain[col]=0;
    }
    while(field.size){
      const [k,first]=field.entries().next().value;
      const queue=[k],cuts=[];
      while(queue.length){
        const i=queue.pop(),q=field.get(i);
        if(!q||q.group!==first.group)continue;
        cuts.push(q);field.delete(i);
        queue.push(i-100,i+100,i-1,i+1);
      }
      const piece=sector(outer,cuts,500000+serial++);
      piece.start=cuts.length<11?.009+.006*rng():.028+.022*rng();
      for(const line of piece.seams)line.end=piece.start;
      plates.push(piece);seams.push(...piece.seams);
    }
    chipped||=!!plates.length;
    return {seams,plates};
  }
  function snapshot(){
    if(!chipped)return;
    const cut=remaining.slice(),list=[];
    for(let col=0;col<256;col++)if(cut[col]<end)list.push({col,from:end,to:cut[col]});
    return {cut,cap:()=>sector(outer,list,-1,true),columns:list.length};
  }
  return {strike,reset,snapshot};
}

// The uncut inner fruit is retained even where a piece of the pool left.
// Only remove exterior triangles. Closed vertical faces are rendered by cap.
export function trimSkirt(g,cut){
  const ix=g.index.array,front=g.groups[0];
  let count=0;
  for(let k=0;k<front.count;k+=3){
    const i=ix[k]>>1,j=ix[k+1]>>1,h=ix[k+2]>>1;
    if(i>=154*257&&i<180*257){
      const col=Math.min(i%257,j%257,h%257),r=Math.floor(Math.min(i,j,h)/257);
      if(cut[col]<end&&r>=cut[col]&&r<mirrored(cut[col]))continue;
    }
    ix[count++]=ix[k];ix[count++]=ix[k+1];ix[count++]=ix[k+2];
  }
  front.count=count;
}
