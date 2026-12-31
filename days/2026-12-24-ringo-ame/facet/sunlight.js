import * as T from 'three/webgpu';
import {attribute,positionLocal,uniform,varying,vec3,exp,smoothstep as fade,mix} from 'three/tsl';
import {study} from './colors/pigment.js';

const V=T.Vector3;
const {clamp,smoothstep}=T.MathUtils;
// One sun in the fruit's table frame. Lower light reaches the exposed
// cheek even after the curved plate has lifted clear of the apple.
export const sunRay=new V(0.37,-1,-0.87).normalize();
export const driftX=-sunRay.x/sunRay.y,driftZ=-sunRay.z/sunRay.y;
export function bend(incident,normal,eta,out){
  const c=-incident.dot(normal);
  const k=1-eta*eta*(1-c*c);
  if(k<=0||c<=0)return false;
  out.copy(incident).multiplyScalar(eta).addScaledVector(normal,eta*c-Math.sqrt(k));
  return true;
}

// Project a small bundle through the front skin and the matching inner
// tangent. This is a first-order lighting approximation for a thin curved
// sheet. The view ray uses the full triangles separately in trace.js.
export function footprint(a,b,n0,n1,ior,floor,hit,inner,out,ray=sunRay){
  const flip=ray.dot(n0)>0;
  const front=flip?b:a,back=flip?a:b,enter=flip?n1:n0,exit=flip?n0:n1;
  const drop=(floor-front.y)/ray.y;
  hit.x=front.x+ray.x*drop;
  hit.z=front.z+ray.z*drop;
  hit.y=front.y-floor;
  hit.u=hit.x;hit.v=hit.z;hit.energy=0;
  if(!bend(ray,enter,1/ior,inner))return;
  const c=exit.dot(inner);
  if(c<.12)return;
  const path=((back.x-front.x)*exit.x+(back.y-front.y)*exit.y+(back.z-front.z)*exit.z)/c;
  hit.length=path*38;
  if(path<=0||path>.18)return;
  exit.negate();
  const ok=bend(inner,exit,ior,out);
  exit.negate();
  if(!ok||out.y>-.11)return;
  const fall=(floor-front.y-inner.y*path)/out.y;
  const dx=front.x+path*inner.x+out.x*fall-hit.x;
  const dz=front.z+path*inner.z+out.z*fall-hit.z;
  // Cut faces truncate a light bundle before a distant grazing exit.
  const offset=Math.hypot(dx,dz);
  if(offset>.36)return;
  hit.u+=dx;hit.v+=dz;
  hit.energy=(1-smoothstep(offset,.095,.36))*smoothstep(-ray.dot(enter),.04,.39);
}

// A projected sugar facet is often narrower than one pixel. Interpolate
// inside each covered MSAA sample on WebGPU instead of extrapolating to
// a pixel centre outside the facet. This applies only to the table passes.
const covered=node=>varying(node).setInterpolation('perspective','sample');

function layer(rig,light,shadeCenter=null,enabled=null,beam=false){
  const m=new T.MeshBasicNodeMaterial(),s=covered(attribute('sunColor','vec4'));
  m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide;m.forceSinglePass=true;
  if(light)m.blending=T.AdditiveBlending;
  let alpha=s.w;
  if(beam){
    // The pale stone clips a purely additive red channel. Resolve the
    // colour of the transmitted light first, then add the narrow core.
    // xy is the local footprint. z carries the path in mm for bulk
    // dyes, or the incident cosine for the angle-selective coating.
    const r2=s.xy.dot(s.xy);
    const lobe=exp(r2.mul(-4)).mul(fade(.65,1,r2).oneMinus());
    const tint=vec3(1.14,exp(s.z.mul(-2.12)).mul(.94).add(.075),
      exp(s.z.mul(-2.04)).mul(.91).add(.066));
    const core=exp(r2.mul(-24)).mul(fade(.48,1.21,s.w));
    const filter=study?mix(study.flat(tint),study.absorb(vec3(-.15,-2.12,-2.04),s.z,1.28).mul(1.1),study.optical):tint;
    const pass=study?mix(filter,study.sheen(s.z).oneMinus(),study.film):filter;
    m.colorNode=pass.add(vec3(.24,.19,.067).mul(core));
    alpha=exp(lobe.mul(s.w).negate()).oneMinus();
  }else{
    m.colorNode=study?study.cast(s.xyz):s.xyz;
    // These light meshes already carry transmitted RGB from the ray.
    if(study&&light)m.colorNode=mix(m.colorNode,s.xyz.mul(.7),study.amber.add(study.film));
    if(study&&!light)alpha=alpha.mul(study.clear.mul(.52).add(study.amber.mul(.26)).add(study.film.mul(.28)).oneMinus());
  }
  // Keep the broad fruit shadow independent of the resting geometry.
  // Sliding the fruit no longer invalidates every settled caustic.
  if(shadeCenter)alpha=alpha.mul(covered(fade(.65,1.18,positionLocal.xz.sub(shadeCenter).length())).mul(.82).add(.18));
  m.opacityNode=enabled?alpha.mul(enabled):alpha;
  const mesh=new T.Mesh(new T.BufferGeometry(),m);
  mesh.frustumCulled=false;mesh.renderOrder=beam?-1.5:light?-1:-2;
  mesh.visible=false;rig.add(mesh);
  let cap=0,tris=0;
  function resize(count,indices){
    mesh.visible=count>0;
    if(!count)return;
    if(count>cap||indices>tris){
      cap=T.MathUtils.ceilPowerOfTwo(Math.max(64,count));
      tris=T.MathUtils.ceilPowerOfTwo(Math.max(256,indices));
      mesh.geometry.dispose();
      const g=mesh.geometry=new T.BufferGeometry();
      const stream=(type,n)=>new T.BufferAttribute(type,n).setUsage(T.StreamDrawUsage);
      g.setAttribute('position',stream(new Float32Array(cap*3),3));
      g.setAttribute('sunColor',stream(new Float32Array(cap*4),4));
      g.setIndex(stream(new Uint32Array(tris),1));
    }
    const g=mesh.geometry;
    g.setDrawRange(0,indices);
    const {position:p,sunColor:c}=g.attributes;
    // Mark only ranges touched by a moving or newly released piece.
    // Ranges separated by a short gap share a single GPU queue write.
    let a=Infinity,b=0,t=Infinity,f=0;
    function commit(){
      if(b<=a)return;
      for(const attr of [p,c]){
        attr.addUpdateRange(a*attr.itemSize,(b-a)*attr.itemSize);attr.needsUpdate=true;
      }
      if(f>t){g.index.addUpdateRange(t,f-t);g.index.needsUpdate=true;}
      t=Infinity;f=0;
      a=Infinity;b=0;
    }
    function dirty(i,n,k,len){
      if(i>b+4096)commit();
      a=Math.min(a,i);b=i+n;
      if(len){t=Math.min(t,k);f=k+len;}
    }
    return {p,c,ix:g.index.array,dirty,commit};
  }
  return {material:m,resize};
}

// On the table a single curved fragment can cast thousands of
// subpixel triangles. Cluster its light samples in local coordinates,
// always pairing the outside point with the original inside point.
// The visible mesh and the view-ray BVH keep all their triangles.
function lightMesh(g,part){
  if(!part.strip||g.groups[0].count<240)return g;
  const {position:p,normal:n,filmMM:h,lipField:lip}=g.attributes;
  const len=g.groups[0].count,ix=g.index.array;
  const slots=new Map(),remap=new Map(),indices=[];
  const scale=part.base?16:21;
  for(let k=0;k<len;k++){
    const i=ix[k];if(remap.has(i))continue;
    const key=Math.round(p.getX(i)*scale)*65536+
      Math.round(p.getY(i)*scale)*256+Math.round(p.getZ(i)*scale);
    let bin=slots.get(key);
    if(!bin){bin={id:2*slots.size,list:[]};slots.set(key,bin);}
    bin.list.push(i);remap.set(i,bin.id);
  }
  for(let k=0;k<len;k+=3){
    const a=remap.get(ix[k]),b=remap.get(ix[k+1]),c=remap.get(ix[k+2]);
    if(a===b||a===c||b===c)continue;
    indices.push(a,b,c);
  }
  if(indices.length<12||indices.length>len*.72)return g;
  const pos=new T.BufferAttribute(new Float32Array(slots.size*6),3);
  const norm=new T.BufferAttribute(new Float32Array(slots.size*6),3);
  const thickness=new T.BufferAttribute(new Float32Array(slots.size*2),1);
  const field=new T.BufferAttribute(new Float32Array(slots.size*8),4);
  const v=new V(),u=new V(),tmp=new V();
  for(const {id,list} of slots.values())for(let side=0;side<2;side++){
    v.setScalar(0);u.setScalar(0);
    let sum=0,margin=0;
    for(const j of list){
      const i=j+side;
      v.add(tmp.fromBufferAttribute(p,i));u.add(tmp.fromBufferAttribute(n,i));
      sum+=h.getX(i);margin+=lip.getW(i);
    }
    v.divideScalar(list.length).toArray(pos.array,(id+side)*3);
    u.normalize().toArray(norm.array,(id+side)*3);
    thickness.setX(id+side,sum/list.length);field.setW(id+side,margin/list.length);
  }
  return {attributes:{position:pos,normal:norm,filmMM:thickness,lipField:field},
    groups:[{count:indices.length}],index:new T.BufferAttribute(new Uint32Array(indices),1)};
}

export function daylight(rig,floor,fruit,ior,dye,cove,exposure){
  const center=uniform(new T.Vector2()),enabled=uniform(1);
  const shade=layer(rig,false,center),light=layer(rig,true,center,enabled),contact=layer(rig,false);
  const penumbra=layer(rig,false),focus=layer(rig,true,null,enabled);
  const fan=layer(rig,false,center,enabled,true);
  if(exposure){
    for(const pass of [light,focus,fan])pass.material.colorNode=pass.material.colorNode.mul(exposure.lamp);
  }
  for(const pass of [shade,light,contact,penumbra,focus,fan]){
    pass.material.opacityNode=pass.material.opacityNode.mul(cove);
  }
  // A small contact can be narrower than a pixel. Integrate the footprint
  // over two elliptical rings rather than inflating the glass silhouette.
  const ring=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
  function spot(dst,index,x,z,rx,rz,r,g,b,alpha){
    const base=index*17,{p,c,ix}=dst;
    let at=index*72;dst.dirty(base,17,at,72);
    p.setXYZ(base,x,floor+.001,z);c.setXYZW(base,r,g,b,alpha);
    for(let k=0;k<8;k++){
      const [dx,dz]=ring[k],i=base+1+k,j=base+1+((k+1)%8);
      p.setXYZ(i,x+dx*rx*.42,floor+.001,z+dz*rz*.42);c.setXYZW(i,r,g,b,alpha*.39);
      p.setXYZ(i+8,x+dx*rx,floor+.001,z+dz*rz);c.setXYZW(i+8,r,g,b,0);
      ix[at++]=base;ix[at++]=i;ix[at++]=j;
      ix[at++]=i;ix[at++]=i+8;ix[at++]=j;
      ix[at++]=j;ix[at++]=i+8;ix[at++]=j+8;
    }
  }
  const a=new V(),b=new V(),n0=new V(),n1=new V(),inner=new V(),out=new V();
  const hit={};
  function area(p,i,j,k){
    i*=3;j*=3;k*=3;
    return Math.abs((p[j]-p[i])*(p[k+2]-p[i+2])-(p[j+2]-p[i+2])*(p[k]-p[i]));
  }
  const use=[],countByGeometry=new WeakMap(),footprints=new WeakMap();
  let revision=0;
  let source=new Float32Array(),dest=new Float32Array();
  function update(items,age,y=floor){
    floor=y;
    revision++;
    // Resolve the broad cast shadow on a 0.15 mm grid. No subpixel jitter
    // from a resting fruit should retrace every motionless flake.
    const fx=Math.round(fruit.position.x*256)/256,fz=Math.round(fruit.position.z*256)/256;
    center.value.set(fx+driftX*(fruit.position.y-floor),fz+driftZ*(fruit.position.y-floor));
    let vertices=0,indices=0,tiny=0;
    use.length=0;
    // At full lift, prepare each new flake once in small batches. This
    // keeps both the mesh conversion and the first projection out of
    // the frame where the user brings back a crowded tabletop.
    const hidden=cove.value<=0;
    for(const item of items){
      if(hidden&&(vertices>=320||use.length>=4))break;
      if(!item.chip||!item.mesh.visible||age<(item.birth??item.part.start))continue;
      if(hidden&&item.lightMesh)continue;
      const g=item.lightMesh??=lightMesh(item.mesh.geometry,item.part),len=g.groups[0].count;
      if(!countByGeometry.has(g)){
        let max=0;
        for(let k=0;k<len;k++)max=Math.max(max,g.index.getX(k));
        countByGeometry.set(g,1+(max>>1));
      }
      use.push(item);
      if(item.part.radius<.052)tiny++;
      vertices+=countByGeometry.get(g);indices+=len;
    }
    if(study){
      // The flight batch hides individual source meshes after this step.
      // Retain this pass's exact selection for a redraw on a paused frame.
      lastVertices=vertices;lastIndices=indices;lastTiny=tiny;
    }
    projectList(vertices,indices,tiny,hidden);
  }
  function projectList(vertices,indices,tiny,hidden){
    const shadow=shade.resize(vertices,indices),glow=light.resize(vertices,indices),occlusion=contact.resize(vertices,indices);
    const softContact=penumbra.resize(17*tiny,72*tiny),caustic=focus.resize(17*tiny,72*tiny);
    const beam=fan.resize(4*vertices,6*vertices);
    if(!vertices)return;
    if(source.length<vertices){
      source=new Float32Array(vertices);dest=new Float32Array(vertices);
    }
    source.fill(0,0,vertices);dest.fill(0,0,vertices);
    let first=0,at=0,dot=0;
    for(const {mesh,part,lightMesh:g} of use){
      const rot=mesh.quaternion;
      const count=countByGeometry.get(g);
      const small=part.radius<.052;
      // Settled plates retain their three projected meshes. Re-evaluate
      // occlusion from the moving fruit without retracing stationary rays.
      // Rewind, reallocation, collisions and optical tuning invalidate
      // this per-slot cache on the very first changed sample.
      let record=footprints.get(g);
      const tinyStore=small?caustic.p:null;
      const sameSlot=record&&record.frame===revision-1&&record.first===first&&record.at===at&&
        record.buffer===glow.p&&record.beam===beam.p;
      if(sameSlot&&record.floor===floor&&record.dot===dot&&record.tinyStore===tinyStore&&
        record.ior===ior.value&&record.dye===dye.value&&record.p.equals(mesh.position)&&record.q.equals(rot)){
        record.frame=revision;first+=count;at+=g.groups[0].count;if(small)dot++;
        continue;
      }
      if(!record){
        record={p:new V(),q:new T.Quaternion(),count};
        footprints.set(g,record);
      }
      Object.assign(record,{frame:revision,floor,first,at,dot,buffer:glow.p,beam:beam.p,tinyStore,
        ior:ior.value,dye:dye.value});
      record.p.copy(mesh.position);record.q.copy(rot);
      // The triangle indices stay fixed while the pose changes. A rewind
      // or reordered release invalidates the exact slot for that part.
      for(const dst of [shadow,glow,occlusion])dst.dirty(first,count,at,sameSlot?0:g.groups[0].count);
      beam.dirty(first*4,count*4,first*6,sameSlot?0:count*6);
      if(!sameSlot){
        const ix=g.index.array;
        for(let j=0;j<g.groups[0].count;j++){
          occlusion.ix[at+j]=shadow.ix[at+j]=glow.ix[at+j]=first+(ix[j]>>1);
        }
        for(let i=first;i<first+count;i++){
          const q=i*4,t=6*i,ix=beam.ix;
          ix[t]=q;ix[t+1]=q+1;ix[t+2]=q+2;ix[t+3]=q+2;ix[t+4]=q+1;ix[t+5]=q+3;
        }
      }
      project(mesh,part,g,record,shadow,glow,occlusion,beam,softContact,caustic);
      first+=count;at+=g.groups[0].count;if(small)dot++;
    }
    if(hidden){
      // Scratch slots have no GPU counterpart. Invalidate every slot
      // before reusing the buffers, including when rewinding or pausing.
      revision++;
      for(const pass of [shade,light,contact,penumbra,focus,fan])pass.resize(0,0);
      return;
    }
    for(const dst of [shadow,glow,occlusion,softContact,caustic,beam])dst?.commit();
  }

  // Each plate occupies a disjoint range. Finish its refraction in place
  // while the projected vertices are hot. The first settled shards change
  // the cache path above, never the inner loops for the moving ones.
  function project(mesh,part,g,record,shadow,glow,occlusion,beam,softContact,caustic){
    const {position,normal,filmMM,lipField}=g.attributes,rot=mesh.quaternion;
    const amber=study?.amber.value,film=study?.film.value;
    const {first,count,at,dot}=record;
    const small=part.radius<.052,width=Math.min(1,part.radius*15);
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,lo=Infinity;
    let energySum=0,ux=0,uz=0,density=0,angleSum=0;
    for(let k=0;k<count;k++){
      const j=k*2,i=k+first;
      a.fromBufferAttribute(position,j).applyQuaternion(rot).add(mesh.position);
      b.fromBufferAttribute(position,j+1).applyQuaternion(rot).add(mesh.position);
      n0.fromBufferAttribute(normal,j).applyQuaternion(rot);
      n1.fromBufferAttribute(normal,j+1).applyQuaternion(rot);
      hit.length=filmMM.getX(j);
      footprint(a,b,n0,n1,ior.value,floor,hit,inner,out);
      const {x,z,u,v,energy}=hit;
      const h=Math.max(0,hit.y);
      const alpha=1/(1+h*(1.3-width));
      const margin=lipField.getW(j);
      const soft=smoothstep(margin,0,.17+Math.min(1.65,h*1.4));
      const thick=clamp(hit.length*dye.value,0,7);
      const cosine=film?Math.min(1,-Math.min(n0.dot(sunRay),n1.dot(sunRay))):1;
      // Separate the blocked incident beam and its re-emergence on
      // the stone. Colour travels with the current pigment setting.
      shadow.p.setXYZ(i,x,floor+.001,z);
      const softShadow=.17+.83*soft;
      // A curved shard touching the stone screens the diffuse sky.
      // The unlit area is directly underneath, distinct from the
      // displaced footprint of a collimated sun beam.
      const low=a.y<b.y?a:b;
      const gap=Math.max(0,low.y-floor)*38;
      if(small){
        x0=Math.min(x0,a.x,b.x);x1=Math.max(x1,a.x,b.x);
        z0=Math.min(z0,a.z,b.z);z1=Math.max(z1,a.z,b.z);
        lo=Math.min(lo,gap);density+=thick;
        energySum+=energy;ux+=energy*u;uz+=energy*v;
        if(film)angleSum+=energy*cosine;
      }
      const near=Math.exp(-gap*1.16)*(.28+.72*smoothstep(margin,0,.23+.43*gap));
      occlusion.p.setXYZ(i,low.x,floor+.0006,low.z);
      occlusion.c.setXYZW(i,.115,.012,.009,near*.58);
      const nearStone=1-smoothstep(gap,1,13);
      shadow.c.setXYZW(i,.26,.01,.004,alpha*(small?.42+.58*soft:softShadow)*(.19+.55*(1-Math.exp(-1.36*thick))));
      glow.p.setXYZ(i,u,floor+.0014,v);
      const flux=energy*alpha*(small?.34+.66*soft:.1+.9*soft)*(.68+.83*nearStone);
      if(amber||film){
        const rgb=study.transmit(thick,cosine);
        glow.c.setXYZW(i,rgb[0],rgb[1],rgb[2],flux);
      }else glow.c.setXYZW(i,Math.exp(-.15*thick),Math.exp(-3.15*thick),Math.exp(-2.8*thick),flux);
      const q=i*4;
      // Use the first corner as scratch space until the neighbouring
      // faces have supplied the incident and focused areas.
      beam.c.setXYZW(q,h,film?cosine:thick,0,energy*(.64+.36*soft)*(small?.62:1)*(.28+.72*smoothstep(gap,.6,9)));
    }
    if(small){
      const x=(x0+x1)*.5,z=(z0+z1)*.5;
      const rx=(x1-x0)*.84+.0032,rz=(z1-z0)*.84+.003;
      const opacity=.62*Math.exp(-lo*1.28);
      spot(softContact,dot,x+rx*.24,z-rz*.10,rx,rz,.112,.019,.012,opacity);
      const d=density/count,w=energySum/Math.max(1,count);
      const cx=energySum?ux/energySum:x,cz=energySum?uz/energySum:z;
      const rgb=amber||film?study.transmit(d,film&&energySum?angleSum/energySum:1):null;
      spot(caustic,dot,cx+rx*.17,cz,rx*.77,rz*.48,rgb?.[0]??1,rgb?.[1]??.38*Math.exp(-3*d),
        rgb?.[2]??.29*Math.exp(-3.5*d),w*Math.exp(-lo*.53)*.56);
    }
    const ix=shadow.ix;
    for(let k=at;k<at+g.groups[0].count;k+=3){
      const i=ix[k],j=ix[k+1],l=ix[k+2];
      const area0=area(shadow.p.array,i,j,l),area1=area(glow.p.array,i,j,l);
      // Weight by projected triangle area. In a fold, several triangles
      // can also add light into the same receiving pixel.
      source[i]+=area0;source[j]+=area0;source[l]+=area0;
      dest[i]+=area1;dest[j]+=area1;dest[l]+=area1;
    }
    focusRays(first,count,glow,beam);
  }
  function focusRays(first,count,glow,beam){
    for(let i=first;i<first+count;i++){
      const ratio=clamp(source[i]/Math.max(1e-9,dest[i]),0,3.7);
      const power=glow.c.getW(i)*ratio;
      glow.c.setW(i,power*.32);
      const peak=smoothstep(ratio,1.05,2.45);
      glow.c.setY(i,glow.c.getY(i)+.065*peak);
      glow.c.setZ(i,glow.c.getZ(i)+.019*peak);
      // Integrate light around each refracted exit on the receiving
      // plane. One third of each triangle belongs to each vertex, and
      // area() gives twice its area. Blur grows with flight distance.
      const q=i*4,h=beam.c.getX(q),depth=beam.c.getY(q);
      const x=glow.p.getX(i),z=glow.p.getZ(i);
      const blur=.011+h*.018;
      const size=Math.sqrt(blur*blur+Math.min(.002,dest[i]/6)*1.7);
      const rx=size*1.35,rz=size;
      const mass=beam.c.getW(q)*source[i]/6;
      const flux=Math.min(1.95,mass*(.66+.53*peak)/(.76*rx*rz));
      for(let j=0;j<4;j++){
        const u=(j&1)*2-1,v=(j&2)-1;
        beam.p.setXYZ(q+j,x+u*rx+v*rz*.19,floor+.0012,z+v*rz-u*rx*.18);
        beam.c.setXYZW(q+j,u,v,depth,flux);
      }
    }
  }
  let lastVertices=0,lastIndices=0,lastTiny=0;
  if(study)study.floor=()=>{
    if(cove.value<=0||!lastVertices)return;
    revision++;
    projectList(lastVertices,lastIndices,lastTiny,false);
  };
  return {update,enabled,material:[shade.material,light.material,penumbra.material,focus.material,fan.material]};
}
