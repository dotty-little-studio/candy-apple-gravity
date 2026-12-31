import * as T from 'three/webgpu';
import {attribute,positionGeometry,normalGeometry,textureLoad,ivec2,int,vec4,mat4,modelWorldMatrix,varying} from 'three/tsl';

// Residue never leaves the skin. Render its three surfaces together instead
// of paying three draw calls per tiny exposed wedge on every later strike.
const surface=['position','normal','uv','filmMM','bruise'];
function join(parts,names){
  const geometry=new T.BufferGeometry();
  const live=new Set(parts.map(({mesh})=>mesh.zone));
  const ranges=[];
  let count=0,indices=0;
  function append(g,from,to,groups){
    ranges.push({g,from,to,groups,base:count});
    count+=to-from;
    for(const group of groups)if(group)indices+=group.count;
  }
  for(const {mesh} of parts){
    const {geometry:g,cover}=mesh;
    if(!cover){append(g,0,g.attributes.position.count,g.groups);continue;}
    // The closed solid still serves picking, inertia and collisions. For
    // this frame copy its two skins and only contiguous exposed wall runs.
    const skin=mesh.supportFloats/3;
    append(g,0,skin,g.groups.slice(0,2));
    for(let i=0;i<cover.length;){
      if(live.has(cover[i])){i++;continue;}
      const start=i++;
      while(i<cover.length&&!live.has(cover[i]))i++;
      const wall={start:g.groups[2].start+6*start,count:6*(i-start)};
      append(g,skin+4*start,skin+4*i,[null,null,wall]);
    }
  }
  for(const name of names){
    const size=ranges[0].g.attributes[name].itemSize;
    const buf=new Float32Array(count*size);
    for(const {g,from,to,base} of ranges)
      buf.set(g.attributes[name].array.subarray(from*size,to*size),base*size);
    geometry.setAttribute(name,new T.BufferAttribute(buf,size));
  }
  return {geometry,ranges,indices:new Uint32Array(indices)};
}
export function crumbs(items,mat){
  if(!items.length)return;
  const {geometry,ranges,indices}=join(items,surface);
  let k=0;
  for(let j=0;j<3;j++){
    const base=k;
    for(const {g,base:dest,from,groups} of ranges){
      const group=groups[j],offset=dest-from;
      if(!group)continue;
      for(let i=group.start;i<group.start+group.count;i++)indices[k++]=g.index.array[i]+offset;
    }
    if(k>base)geometry.addGroup(base,k-base,j);
  }
  geometry.setIndex(new T.BufferAttribute(indices,1));
  return new T.Mesh(geometry,mat);
}

// One row per body. Columns are the three local basis vectors with their
// translations packed in w. The shader retains the pre-break position for
// ray traversal, imperfections, bubbles and the matching reverse face.
export function poseSheet(){
  const data=new Float32Array(4*4*4096);
  const tex=new T.DataTexture(data,4,4096,T.RGBAFormat,T.FloatType);
  tex.needsUpdate=true;
  const matrix=new T.Matrix4();
  let lower=Infinity,upper=-1;
  function set(index,mesh){
    lower=Math.min(lower,index);upper=Math.max(upper,index);
    const m=matrix.makeRotationFromQuaternion(mesh.quaternion).elements;
    const k=index*16,p=mesh.position;
    for(let d=0;d<3;d++){
      const i=4*d;
      data[k+i]=m[i];data[k+i+1]=m[i+1];data[k+i+2]=m[i+2];
    }
    data[k+3]=p.x;data[k+7]=p.y;data[k+11]=p.z;
  }
  function nodes(){
    const id=attribute('bodyIndex','vec2');
    const read=i=>varying(textureLoad(tex,ivec2(i,int(id.x))),undefined);
    const x=read(0),y=read(1),z=read(2);
    const m=mat4(vec4(x.xyz,0),vec4(y.xyz,0),vec4(z.xyz,0),vec4(x.w,y.w,z.w,1));
    const world=modelWorldMatrix.mul(m);
    return {world,local:varying(positionGeometry),fine:id.y,
      position:m.mul(vec4(positionGeometry,1)).xyz,
      normal:world.mul(vec4(varying(normalGeometry),0)).xyz.normalize()};
  }
  function update(renderer,rows){
    const backend=renderer?.backend,texture=backend?.isWebGPUBackend&&backend.get(tex)?.texture;
    if(upper<lower)return;
    if(rows&&texture)backend.device.queue.writeTexture({texture,origin:[0,lower,0]},data.subarray(lower*16,(upper+1)*16),
      {bytesPerRow:64},[4,upper-lower+1,1]);
    else if(rows)tex.needsUpdate=true;
    lower=Infinity;upper=-1;
  }
  // The last layer shares one background capture, writes depth and
  // replaces the covered samples without blending. Resolve its nearest
  // depths first so hidden samples need no multi-bounce refraction.
  const depthOnly=new T.MeshBasicNodeMaterial();
  depthOnly.positionNode=nodes().position;
  depthOnly.colorWrite=false;depthOnly.depthWrite=true;
  depthOnly.transparent=true;depthOnly.blending=T.NoBlending;
  return {set,nodes,tex,update,depthOnly,capacity:tex.image.height};
}

// A page is shared by successive strikes. Only new vertices and changed
// indices are uploaded. The three original glass passes still use the
// same triangles, shader, trace tree and one pose per independently moving
// flake. A rewind can drop the tail without touching older pose slots.
const attributes=[...surface,'traceInfo','lipField'];
function page(parent,materials,poses,first,capacity,indexLimit){
  let vertices=0,indices=0,invalid=0;
  const ranges=[],base=new T.BufferGeometry();
  const stream=(a,n)=>new T.BufferAttribute(a,n).setUsage(T.StreamDrawUsage);
  for(const name of attributes){
    const size=first.attributes[name].itemSize;
    base.setAttribute(name,stream(new Float32Array(size*capacity),size));
  }
  const ids=stream(new Float32Array(2*capacity),2);
  base.setAttribute('bodyIndex',ids);
  const batches=materials.map((material,l)=>{
    const g=new T.BufferGeometry();
    for(const [key,attr] of Object.entries(base.attributes))g.setAttribute(key,attr);
    g.setIndex(stream(new Uint32Array(indexLimit),1));
    const mesh=new T.Mesh(g,material);
    mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=4+l;
    parent.add(mesh);return mesh;
  });
  // After both back layers, just before the last capture. Share the exact
  // index range and vertices, with no additional CPU copies or uploads.
  const front=batches[2],cover=new T.Mesh(front.geometry,poses.depthOnly);
  cover.renderOrder=front.renderOrder-.5;
  cover.visible=false;cover.frustumCulled=false;
  parent.add(cover);
  function append(item,slot){
    const g=item.mesh.geometry,n=g.attributes.position.count;
    if(vertices+n>capacity||indices+g.index.count>indexLimit)return false;
    for(const name of attributes){
      const dst=base.attributes[name];
      dst.array.set(g.attributes[name].array,vertices*dst.itemSize);
    }
    const grade=({dust:1,grit:.74,flake:.42,rim:.16})[item.part.kind]??0;
    for(let j=vertices;j<vertices+n;j++)ids.setXY(j,slot,grade);
    ranges.push({item,slot,vertices,indices,layer:-1,ix:Uint32Array.from(g.index.array,i=>i+vertices)});
    vertices+=n;indices+=g.index.count;
    return true;
  }
  let uploaded=0;
  function trim(end){
    while(ranges.length&&ranges.at(-1).slot>=end){
      const r=ranges.pop();
      vertices=r.vertices;indices=r.indices;
      if(r.layer>=0)invalid|=1<<r.layer;
    }
    uploaded=Math.min(uploaded,vertices);
    return ranges.length;
  }
  function update(){
    if(vertices>uploaded){
      for(const a of Object.values(base.attributes)){
        a.addUpdateRange(uploaded*a.itemSize,(vertices-uploaded)*a.itemSize);a.needsUpdate=true;
      }
      uploaded=vertices;
    }
    let mask=invalid;invalid=0;
    for(const r of ranges){
      const {mesh,released}=r.item;
      const layer=released&&!r.item.screenDisk?.outside?mesh.renderOrder-4:-1;
      if(released){
        if(layer>=0&&(!r.q||!r.q.equals(mesh.quaternion)||!r.p.equals(mesh.position)||r.layer<0)){
          poses.set(r.slot,mesh);
          (r.q??=new T.Quaternion()).copy(mesh.quaternion);
          (r.p??=new T.Vector3()).copy(mesh.position);
        }
        mesh.visible=false;
      }
      if(layer!==r.layer){
        if(r.layer>=0)mask|=1<<r.layer;
        if(layer>=0)mask|=1<<layer;
        r.layer=layer;
      }
    }
    for(const [l,b] of batches.entries()){
      if(!(mask&(1<<l)))continue;
      const g=b.geometry;
      let n=0;
      for(const r of ranges)if(r.layer===l){
        g.index.array.set(r.ix,n);n+=r.ix.length;
      }
      b.visible=!!n;g.setDrawRange(0,n);
      if(b===front)cover.visible=b.visible;
      if(n){g.index.addUpdateRange(0,n);g.index.needsUpdate=true;}
    }
  }

  function dispose(){
    parent.remove(cover);
    cover.dispose(); // front owns the shared geometry
    for(const b of batches){
      parent.remove(b);
      b.geometry.dispose();
      b.dispose();
    }
  }
  return {append,trim,update,dispose};
}
export function flightPool(parent,materials,poses){
  const pages=[];
  function append(items,offset){
    if(offset+items.length>poses.capacity)throw Error('Flight pose sheet full');
    for(const [i,item] of items.entries()){
      if(pages.at(-1)?.append(item,offset+i))continue;
      const g=item.mesh.geometry;
      const block=page(parent,materials,poses,g,Math.max(65536,g.attributes.position.count),Math.max(196608,g.index.count));
      pages.push(block);
      block.append(item,offset+i);
    }
  }
  function trim(end){
    while(pages.length&&!pages.at(-1).trim(end))pages.pop().dispose();
  }
  return {append,trim,update(){for(const block of pages)block.update();},dispose:()=>trim(0)};
}
// Compile the same materials during the existing warm-up.
export function flightBatch(parent,items,materials,poses,offset){
  if(!items.length)return;
  const pool=flightPool(parent,materials,poses);
  pool.append(items,offset);
  return pool;
}
