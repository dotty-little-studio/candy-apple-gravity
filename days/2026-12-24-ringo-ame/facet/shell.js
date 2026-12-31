import * as T from 'three/webgpu';
import {release} from './partition.js';
import {liftValue} from './lift.js';

// Original points on the two surfaces occupy stable even/odd slots.
// Each cut adds vertices only on its own boundary. Unreferenced points
// underneath a hole stay out of the index buffer, mass and rendering.
const templates=new WeakMap();
// Cutting a neighbouring plate replaces that cell's triangle list.
// Unchanged residual wedges keep their original break, bevel and shine.
const remnantGeometry=new WeakMap();
export function primeSkin(inner,outer){
  const size=outer.attributes.position.count;
  const pos=new Float32Array(size*6),norm=new Float32Array(size*6);
  const tex=new Float32Array(size*4),depth=new Float32Array(size*2);
  for(let i=0;i<size;i++){
    for(const [s,g] of [outer,inner].entries()){
      const a=g.attributes,j=2*i+s;
      for(let k=0;k<3;k++){
        pos[j*3+k]=a.position.array[3*i+k];
        norm[j*3+k]=(s?-1:1)*a.normal.array[3*i+k];
      }
      tex[j*2]=a.uv.getX(i);tex[j*2+1]=a.uv.getY(i);
    }
    const k=6*i;
    depth[2*i]=depth[2*i+1]=38*Math.hypot(pos[k]-pos[k+3],pos[k+1]-pos[k+4],pos[k+2]-pos[k+5]);
  }
  const original={position:pos,normal:norm,uv:tex,filmMM:depth};
  templates.set(outer,original);
  return original;
}
function fixedBuffer(net,part){
  const {inner,outer,nodes}=net,begin=outer.attributes.position.count;
  const base=templates.get(outer)??primeSkin(inner,outer);
  const limit=begin+net.crossings;
  const total=part.surfaces.reduce((sum,t)=>sum+t.length,0);
  const g=new T.BufferGeometry(),walls=part.boundary.length;
  for(const [name,size] of Object.entries({position:3,normal:3,uv:2,filmMM:1})){
    // Reserve the final twelve vertices of each faceted wall up front.
    const a=new Float32Array(size*(2*limit+12*walls));
    a.set(base[name]);g.setAttribute(name,new T.BufferAttribute(a,size));
  }
  const {position,normal,filmMM,uv}=g.attributes;
  const p=new T.Vector3(),n=new T.Vector3(),v=new T.Vector2(),a=new T.Vector3(),b=new T.Vector3();
  for(let id=begin;id<limit;id++){
    for(let j=0;j<2;j++){
      const dest=2*id+j,src=(j?inner:outer).attributes;
      p.setScalar(0);n.setScalar(0);v.setScalar(0);
      for(const [i,f] of nodes.get(id).src){
        p.addScaledVector(a.fromBufferAttribute(src.position,i),f);
        n.addScaledVector(a.fromBufferAttribute(src.normal,i),f);
        v.x+=src.uv.getX(i)*f;v.y+=src.uv.getY(i)*f;
      }
      v.x=(nodes.get(id).x*128/Math.PI+74)/256;
      v.x-=Math.floor(v.x);
      if(j)n.negate();
      n.normalize();
      position.setXYZ(dest,p.x,p.y,p.z);normal.setXYZ(dest,n.x,n.y,n.z);uv.setXY(dest,v.x,v.y);
    }
    const k=2*id,d=38*a.fromBufferAttribute(position,k).distanceTo(b.fromBufferAttribute(position,k+1));
    filmMM.setX(k,d);filmMM.setX(k+1,d);
  }
  const ix=new Uint32Array(2*total+walls*6);
  let j=0;
  for(const tris of part.surfaces)for(let k=0;k<tris.length;k+=3){
    // Topology is welded, but UV 0 has a second rendering slot at UV 1.
    const wrap=uv.getX(2*tris[k])>.99||uv.getX(2*tris[k+1])>.99||uv.getX(2*tris[k+2])>.99;
    for(let s=0;s<3;s++){
      let a=tris[k+s];
      if(wrap&&a<begin&&a%257===0)a+=256;
      ix[j+s]=2*a;ix[j+total+2-s]=2*a+1;
    }
    j+=3;
  }
  let i=2*limit,t=2*total;
  for(const [s,u] of part.boundary){
    for(const v of [2*u,2*s,2*s+1,2*u+1]){
      position.copyAt(i,position,v);filmMM.copyAt(i,filmMM,v);i++;
    }
    ix.set([i-4,i-3,i-2,i-4,i-2,i-1],t);t+=6;
  }
  g.setIndex(new T.BufferAttribute(ix,1));
  g.addGroup(0,total,0);g.addGroup(total,total,1);
  if(walls)g.addGroup(2*total,6*walls,2);
  return {...part,geometry:g,direct:true,skinCount:2*limit,center:new T.Vector3(),normal:new T.Vector3(),radius:1.3};
}

export function buffer(net,part){
  if(part.id<0&&net.permanent)return fixedBuffer(net,part);
  const {inner,outer,nodes}=net;
  const depth=[],pos=[],norm=[],uv=[],front=[],back=[],walls=[],indices=new Map();
  const p=new T.Vector3(),n=new T.Vector3(),v=new T.Vector2();
  const center=new T.Vector3(),normal=new T.Vector3();
  function index(id){
    if(indices.has(id))return indices.get(id);
    const base=pos.length/3;indices.set(id,base);
    const src=nodes.get(id)?.src||[[id,1]];
    for(const g of [outer,inner]){
      p.setScalar(0);n.setScalar(0);v.setScalar(0);
      const a=g.attributes;
      for(const [i,f] of src){
        p.x+=a.position.getX(i)*f;p.y+=a.position.getY(i)*f;p.z+=a.position.getZ(i)*f;
        n.x+=a.normal.getX(i)*f;n.y+=a.normal.getY(i)*f;n.z+=a.normal.getZ(i)*f;
        v.x+=a.uv.getX(i)*f;v.y+=a.uv.getY(i)*f;
      }
      if(g===inner)n.negate();
      else{center.add(p);normal.add(n);}
      pos.push(p.x,p.y,p.z);norm.push(...n.normalize().toArray());uv.push(v.x,v.y);
    }
    // At the impact point the break cuts diagonally through the film.
    // The complementary wedge stays on the skin, using the same cut plane.
    if(part.spall){
      const a=base*3,q=nodes.get(id);
      const f=.28+.17*Math.sin(36*q.x-21*q.y+(net.cells[part.id].spallKey??part.id))+.042*Math.sin(133*q.y);
      for(let j=0;j<3;j++)pos[a+j+(part.residue?0:3)]=T.MathUtils.lerp(pos[a+j],pos[a+j+3],f);
    }
    const mm=38*Math.hypot(...pos.slice(base*3,base*3+3).map((x,i)=>x-pos[base*3+3+i]));
    depth.push(mm,mm);
    return base;
  }
  for(const tris of part.surfaces){
    for(let i=0;i<tris.length;i+=3){
      const a=index(tris[i]),b=index(tris[i+1]),c=index(tris[i+2]);
      front.push(a,b,c);back.push(c+1,b+1,a+1);
    }
  }
  center.divideScalar(indices.size);normal.normalize();
  const get=i=>new T.Vector3().fromArray(pos,i*3);
  let radius=0;
  for(const [s,t] of part.boundary){
    const a=index(s),b=index(t),k=pos.length/3;
    const points=[get(b),get(a),get(a+1),get(b+1)];
    const face=new T.Triangle(...points).getNormal(new T.Vector3());
    for(const [i,point] of points.entries()){
      depth.push(depth[i===0||i===3?b:a]);
      radius=Math.max(radius,point.distanceTo(center));
      pos.push(...point.toArray());norm.push(...face.toArray());uv.push(i%2,i<2?0:1);
    }
    walls.push(k,k+1,k+2,k,k+2,k+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('filmMM',new T.Float32BufferAttribute(depth,1));
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(front.concat(back,walls));
  g.addGroup(0,front.length,0);g.addGroup(front.length,back.length,1);
  if(walls.length)g.addGroup(front.length+back.length,walls.length,2);
  return {...part,geometry:g,center,normal,radius};
}

export function pieces(net,force,adhesion,held=[]){
  const states=net.states??release(net,force,adhesion);
  const fixed={id:-1,surfaces:[net.rest],boundary:[]},parts=new Map([[-1,fixed]]);
  const owner=net.cells.map(c=>{
    if(net.lost?.has(c.id)){
      if(!net.residues?.has(c.id))return null;
      const remnant={id:c.id,residue:true,area:c.area,surfaces:[c.tris],boundary:[]};
      parts.set(c.id,remnant);
      return remnant;
    }
    const state=states[c.id],id=state?.id??-1;
    if(!parts.has(id))parts.set(id,{...state,surfaces:[],boundary:[]});
    const part=parts.get(id);
    part.surfaces.push(c.tris);
    return part;
  });
  for(const {id,other,a,b} of net.edges.values()){
    if(other===undefined||owner[id]===owner[other])continue;
    owner[id]?.boundary.push([a,b]);owner[other]?.boundary.push([b,a]);
  }
  const result=[];
  for(const part of parts.values()){
    part.spall=net.residues?.has(part.id)||!net.permanent&&net.mode==='C'&&part.area<.0095&&!part.attached;
    if(part.attached){
      // A neighbouring cut can replace tris on an old rim. Only reuse
      // the polished faces and BVH if *every* input list is unchanged.
      // Separate attributes retain each replay's own lift time.
      const prev=held.find(i=>i.part.id===part.id)?.part;
      if(prev?.geometry.attributes.traceInfo&&prev.surfaces.length===part.surfaces.length&&
        part.surfaces.every((s,i)=>s===prev.surfaces[i])){
        result.push({...part,normal:prev.normal,center:prev.center,radius:prev.radius,
          geometry:prev.geometry.clone(),reused:true});
        continue;
      }
    }
    if(part.residue){
      const cached=remnantGeometry.get(part.surfaces[0]);
      if(cached?.geometry.attributes.bruise){
        result.push({...cached,reused:true});continue;
      }
    }
    result.push(buffer(net,part));
    if(part.spall&&!part.residue){
      const remnant=buffer(net,{...part,residue:true,id:part.id});
      result.push(remnant);
      if(net.permanent)remnantGeometry.set(part.surfaces[0],remnant);
    }else if(part.residue)remnantGeometry.set(part.surfaces[0],result.at(-1));
  }
  return result;
}

// One rigid motion for the whole surviving patch. A point on the far
// lip is pinned; the gap increases continuously with lever length.
export function hinge(part){
  const {pivot,axis,angle}=part.joint;
  return (mesh,time)=>{
    const tilt=liftValue(part,time)*angle;
    mesh.quaternion.setFromAxisAngle(axis,tilt);
    mesh.position.copy(pivot).applyQuaternion(mesh.quaternion).negate().add(pivot);
  };
}
