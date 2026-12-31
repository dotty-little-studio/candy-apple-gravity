// Project both the shadow and the light that actually leaves the moving
// candy onto ②. Only the peel material consumes this field.
import * as T from 'three/webgpu';
import {vec3,vec2,uniform,texture,positionWorld,normalWorld,smoothstep,mix} from 'three/tsl';
import {sunRay,bend} from './sunlight.js';
import {receiver,span} from './receiver.js';
import {peelLight} from './peel-light.js';
import {study} from './colors/pigment.js';
const channels=study?4:3;

const V=T.Vector3,{smoothstep:fade}=T.MathUtils;
const size=320,scale=size/span,mid=(size-1)*.5;
const cache=new WeakMap();

const inside=new V(),normal=new V();
// Snell twice, with the actual distance between the two tangent planes.
// Reverse the order when the concave face turns into the sun.
export function transmit(pole,ray,index,out){
  const {a,b,na,nb}=pole,flip=ray.dot(na)>0;
  const front=flip?b:a,enter=flip?nb:na,back=flip?a:b,exit=flip?na:nb;
  if(!bend(ray,enter,1/index,inside))return false;
  const cosine=exit.dot(inside);
  if(cosine<.07)return false;
  const path=out.start.subVectors(back,front).dot(exit)/cosine;
  if(path<=0||path>.25||!bend(inside,normal.copy(exit).negate(),index,out.ray))return false;
  out.start.copy(front).addScaledVector(inside,path);
  out.mm=path*38;
  out.incidence=-ray.dot(enter);
  out.emergence=exit.dot(out.ray);
  return true;
}

// Angle on the air side, by reciprocity, at both interfaces. The normal-incidence
// transmission on both faces is accounted for separately in cast().
function pass(cosine){
  const f=1-Math.min(1,Math.max(0,cosine));
  return 1-f*f*f*f*f;
}

// The outside index triplets have a matching inside (+1). The cut faces,
// unused vertices under holes and the opposite winding are excluded.
// Weight by area so extra tessellation at a fracture cannot add light.
function patches(g){
  const cached=cache.get(g);
  if(cached)return cached;
  const faces=[];
  const {position:p,normal:n}=g.attributes,ix=g.index.array,front=g.groups[0];
  const x=new V(),y=new V(),z=new V();
  // Rebuild each side from its own triangles. Average the slopes at the
  // vertices before bending the light so a coarse mesh cannot act as a
  // row of tiny prisms. Do not include the cut walls or the polished normals.
  const normals=[];
  for(let i=front.start;i<front.start+front.count;i+=3){
    const a=ix[i],b=ix[i+1],c=ix[i+2];
    function face(s){
      x.fromBufferAttribute(p,a+s);
      return y.fromBufferAttribute(p,b+s).sub(x).cross(z.fromBufferAttribute(p,c+s).sub(x)).clone();
    }
    const na=face(0),nb=face(1).negate(),area=na.length()*.5;
    if(area<1e-9||nb.lengthSq()<1e-16)continue;
    if(na.dot(x.fromBufferAttribute(n,a))<0){na.negate();nb.negate();}
    for(const j of [a,b,c]){
      (normals[j]??=new V()).add(na);
      (normals[j+1]??=new V()).add(nb);
    }
    faces.push({a,b,c,area});
  }
  for(const d of normals)if(d)d.normalize();
  const rows=[];
  // A rapidly changing thickness gradient fans one triangle into a
  // visibly striped footprint. Integrate these triangles at three interior
  // points, conserving their area. Smooth parts still cost one ray each.
  for(const {a,b,c,area} of faces){
    x.addVectors(normals[a],normals[a+1]);
    y.addVectors(normals[b],normals[b+1]);
    z.addVectors(normals[c],normals[c+1]);
    const variation=Math.max(x.distanceToSquared(y),x.distanceToSquared(z),y.distanceToSquared(z));
    const fine=variation>.000049&&area>.000035;
    const points=fine?[a,b,c]:[a];
    for(const j of points){
      function point(s){
        x.fromBufferAttribute(p,a+s).add(y.fromBufferAttribute(p,b+s)).add(z.fromBufferAttribute(p,c+s));
        if(fine)x.addScaledVector(y.fromBufferAttribute(p,j+s),3);
        return x.clone().multiplyScalar(fine?1/6:1/3);
      }
      function normal(s){
        const n=normals[a+s].clone().add(normals[b+s]).add(normals[c+s]);
        if(fine)n.addScaledVector(normals[j+s],3);
        return n.normalize();
      }
      rows.push({a:point(0),b:point(1),na:normal(0),nb:normal(1),area:area/points.length});
    }
  }
  cache.set(g,rows);
  return rows;
}

// Compact radial kernel normalized by its integral. Both footprints widen
// with distance, but only the outgoing one can converge and form folds.
function deposit(field,u,v,radius,flux,lit,warm,spectrum){
  const x=u*scale+mid,y=v*scale+mid,r=radius*scale,inv=1/(r*r);
  const lo=Math.max(0,Math.ceil(x-r)),hi=Math.min(size-1,Math.floor(x+r));
  const top=Math.max(0,Math.ceil(y-r)),bottom=Math.min(size-1,Math.floor(y+r));
  const weight=4*flux/(Math.PI*radius*radius);
  if(field.gpu){
    const red=lit?spectrum?.[0]??1:0;
    const green=lit?spectrum?spectrum[1]*.5:warm:0;
    field.gpu.add(x,y,inv,weight,lo,hi,top,bottom,red,lit?0:1,green,spectrum?.[2]??0);
    return;
  }
  const data=field.data;
  field.first=Math.min(field.first,top*size+lo);
  field.end=Math.max(field.end,bottom*size+hi+1);
  for(let j=top;j<=bottom;j++){
    const dy=1-(j-y)*(j-y)*inv;
    for(let i=lo;i<=hi;i++){
      const f=dy-(i-x)*(i-x)*inv;
      if(f<=0)continue;
      const k=(i+j*size)*channels,value=f*f*f*weight;
      if(study&&spectrum){
        data[k]+=value*spectrum[0];data[k+2]+=value*spectrum[1]*.5;data[k+3]+=value*spectrum[2];
      }else if(lit){data[k]+=value;data[k+2]+=value*warm;}
      else data[k+1]+=value;
    }
  }
}

const inv=new T.Quaternion(),incoming=new V(),origin=new V(),pos=new V();
const exit={start:new V(),ray:new V()};
function cast(item,source,depth,field,fruit,index,dye){
  const {mesh,part}=item,{u,v,ray}=source;
  const q=mesh.quaternion;
  origin.subVectors(mesh.position,fruit.position);
  pos.copy(part.center).applyQuaternion(q).add(origin);
  const h=-pos.dot(ray),r=part.radius;
  if(h< -r-.26||h>4.5+r||pos.lengthSq()-h*h>(1.22+r+.33*Math.max(0,h))**2)return;
  incoming.copy(ray).applyQuaternion(inv.copy(q).invert());
  const gain=fade(r,.073,.17);
  const through=(1-((index-1)/(index+1))**2)**2;
  let energy=0,rays=0;
  for(const patch of patches(mesh.geometry)){
    const flip=patch.na.dot(incoming)>0;
    const cosine=-incoming.dot(flip?patch.nb:patch.na);
    if(cosine<=.02)continue;
    pos.copy(flip?patch.b:patch.a).applyQuaternion(q).add(origin);
    const sx=pos.dot(u),sy=pos.dot(v),sz=-pos.dot(ray);
    const z=depth.at(sx,sy);
    const flux=gain*patch.area*cosine*(1-fade(sz,2.9,4.5));
    const gap=sz-z;
    if(z> -1.5&&gap>0){
      deposit(field,sx,sy,.034+.011*gap,flux*fade(gap,.006,.105),false,0);
    }
    if(!transmit(patch,incoming,index,exit))continue;
    const d=exit.ray.applyQuaternion(q),forward=d.dot(ray);
    if(forward<.77)continue;
    pos.copy(exit.start).applyQuaternion(q).add(origin);
    const x=pos.dot(u),y=pos.dot(v),height=-pos.dot(ray);
    const dx=d.dot(u)/forward,dy=d.dot(v)/forward;
    let travel=height-(z> -1.5?z:.2);
    // Solve the bent ray against the reprojected skin. Local variations in
    // either normal move just this patch, never the rest of its shard.
    for(let j=0;j<2;j++){
      const hit=depth.at(x+dx*travel,y+dy*travel);
      if(hit< -1.5){travel=-1;break;}
      travel=height-hit;
    }
    if(travel<=.003)continue;
    const mm=exit.mm*dye;
    const spectrum=study?.optical.value?study.transmit(mm,cosine):null;
    const power=flux*fade(travel,.003,.087)*fade(forward,.77,.94)
      *through*pass(cosine)*pass(exit.emergence)*(spectrum?1:Math.exp(-.086*mm));
    if(power<=0)continue;
    // Resolve a bright caustic core without making individual triangles
    // visible. A distant shard sees a wider projection of the solar disc.
    const radius=Math.hypot(.021,travel*.012);
    deposit(field,x+dx*travel,y+dy*travel,radius,power,true,Math.exp(-1.34*mm),spectrum);
    energy+=power;rays++;
  }
  if(rays)return {id:item.chip.id,hit:item.chip.batch.id,sun:ray===sunRay,rays,energy};
}

function projector(ray,gpu){
  const u=new V().crossVectors(ray,new V(0,1,0)).normalize();
  const v=new V().crossVectors(u,ray);
  const right=uniform(new V()),up=uniform(new V()),light=uniform(new V());
  const pixels=gpu?null:new Uint8Array(size*size*4);
  const tex=gpu?.texture??new T.DataTexture(pixels,size,size);
  if(!gpu){
    tex.minFilter=tex.magFilter=T.LinearFilter;
    tex.needsUpdate=true;
  }
  function read(p){
    const uv=vec2(p.dot(right),p.dot(up)).div(span).add(.5);
    const sample=texture(tex,uv);
    return study?sample.mul(new T.Vector4(4,4,2,4)):sample.rgb.mul(vec3(4,4,2));
  }
  let active=false;
  function orient(rotation){
    right.value.copy(u).applyQuaternion(rotation);
    up.value.copy(v).applyQuaternion(rotation);
    light.value.copy(ray).negate().applyQuaternion(rotation);
  }
  function write({first,end,data}){
    if(gpu)return gpu.draw();
    if(!active&&first>=end)return;
    if(active)pixels.fill(0);
    active=first<end;
    for(let i=4*first,k=channels*first;i<4*end;i+=4,k+=channels){
      pixels[i]=Math.min(255,data[k]*(255/4)+.5);
      pixels[i+1]=Math.min(255,data[k+1]*(255/4)+.5);
      pixels[i+2]=Math.min(255,data[k+2]*127.5+.5);
      if(study)pixels[i+3]=Math.min(255,data[k+3]*(255/4)+.5);
    }
    tex.needsUpdate=true;
  }
  // CPU readout for studies in the same rig-relative coordinates.
  function probe(p,n){
    const x=Math.round(mid+p.dot(u)*scale),y=Math.round(mid+p.dot(v)*scale);
    if(x<0||y<0||x>=size||y>=size)return 0;
    return (gpu?gpu.red(x,y):pixels[4*(x+y*size)])*(4/255)*fade(-n.dot(ray),.01,.66);
  }
  return {ray,u,v,light,read,orient,write,probe};
}

export function refraction(apple,fruit,rig,ior,dye,enabled,room,renderer){
  const depth=receiver(apple.geometry);
  const gpu=peelLight(renderer,size);
  const field={gpu,data:gpu?null:new Float32Array(channels*size*size),first:size*size,end:0};
  const src=projector(sunRay,gpu);
  const center=uniform(new V()),p=positionWorld.sub(center);
  const skin=apple.material.colorNode;
  // The straight beam gives the outline. Keep the concentrated part of
  // the two-interface solution separate from ordinary dyed transmission.
  // A flat sheet or two overlapping parallel sheets cannot focus light.
  const power=src.read(p);
  const direct=smoothstep(.01,.66,normalWorld.dot(src.light)).mul(room.incident(positionWorld)).mul(enabled);
  const shadow=power.y.mul(-4.4).exp().oneMinus();
  const shade=vec3(.865,.978,.82).mul(shadow).oneMinus();
  const red=power.x.div(power.y.max(1));
  const green=power.z.div(power.x.max(.01)).clamp();
  const concentrate=uniform(1);
  const excess=red.sub(1).max(0);
  // The rays can focus *beyond* the shadow of a tilted edge. Let those
  // rays reach the skin too. Compress the brightest caustics gradually.
  const focus=excess.div(excess.mul(.31).add(1))
    .mul(smoothstep(.012,.21,excess)).mul(concentrate);
  const base=red.min(1);
  const transmitted=vec3(base.mul(.78).add(focus.mul(2.85)),
    base.mul(green).mul(green.mul(.4).add(.12)).add(focus.mul(green.mul(.59).add(.105))),
    base.mul(green.sqrt()).mul(.36).add(focus.mul(green).mul(.14)));
  let rays=transmitted;
  if(study){
    const rgb=vec3(power.x,power.z.mul(2),power.w).div(power.y.max(1));
    const hot=rgb.sub(1).max(0);
    const caustic=hot.div(hot.mul(.31).add(1)).mul(smoothstep(.012,.21,hot)).mul(concentrate);
    rays=mix(study.flat(transmitted),rgb.min(1).mul(.79).add(caustic.mul(2.25)),study.optical);
  }
  let tinted=skin.mul(shade.add(rays));
  if(study){
    // In the film study the blocked sun is neutral. Most of the returning
    // light is absorbed by the peel. A small surface return retains its
    // incident colour, even in bands where the red peel is very dark.
    const wax=skin.mul(.78).add(.122);
    const lit=skin.mul(shadow.mul(.70).oneMinus()).add(wax.mul(rays));
    tinted=mix(tinted,lit,study.film);
  }
  const over=tinted.r.sub(.78).max(0);
  const knee=over.mul(-1/.22).exp().oneMinus().mul(.22);
  const soft=tinted.sub(vec3(over.sub(knee).mul(smoothstep(0,.3,power.x)),0,0));
  apple.material.colorNode=mix(skin,soft,direct.clamp());

  const list=[],active=[],poses=[];
  const prior=new T.Quaternion();
  let lastIndex,lastDye,lastCount=-1;
  function update(items,omitBeam){
    center.value.copy(fruit.position).applyQuaternion(rig.quaternion).add(rig.position);
    src.orient(rig.quaternion);
    // Reuse the light-space field when paused or settled, even if the rig
    // has been turned. An exact pose check also works for arbitrary seeks.
    let changed=!prior.equals(fruit.quaternion)||lastIndex!==ior.value||lastDye!==dye.value;
    active.length=0;
    for(const item of items){
      if(!item.released||!item.chip||item.part.radius<=.073||item.parent)continue;
      // Paired exposures for the light study. Keep this chip and its
      // collision history visible in both, suppress only its projection.
      if(omitBeam&&item.chip.batch.id===omitBeam[0]&&item.chip.id===omitBeam[1])continue;
      const {mesh,part}=item;
      origin.subVectors(mesh.position,fruit.position);
      pos.copy(part.center).applyQuaternion(mesh.quaternion).add(origin);
      if(pos.lengthSq()>=(4.8+part.radius)**2||pos.y+part.radius< -1.1)continue;
      const pose=poses[active.length]??={position:new V(),q:new T.Quaternion()};
      if(pose.geometry!==mesh.geometry||!pose.position.equals(origin)||!pose.q.equals(mesh.quaternion)){
        changed=true;
        pose.geometry=mesh.geometry;pose.position.copy(origin);pose.q.copy(mesh.quaternion);
      }
      active.push(item);
    }
    if(!changed&&active.length===lastCount)return;
    poses.length=lastCount=active.length;
    prior.copy(fruit.quaternion);lastIndex=ior.value;lastDye=dye.value;
    list.length=0;
    gpu?.begin();
    if(field.first<field.end)field.data.fill(0,channels*field.first,channels*field.end);
    field.first=size*size;field.end=0;
    if(active.length)depth.update(fruit.quaternion,src);
    for(const item of active){
      const record=cast(item,src,depth,field,fruit,ior.value,dye.value);
      if(record)list.push(record);
    }
    src.write(field);
  }
  return {update,concentrate,probe:src.probe,state:()=>list.slice()};
}
