import * as T from 'three/webgpu';
import {Fn,expression,wgslFn} from 'three/tsl';
import {fractureCost,treeWriter} from './trace-tree.js';

// Edge directions from the actual cut, independent of the triangle
// diagonals. Opposite contributions cancel on every internal edge.
function edgeField(g,end){
  const {position:p,normal:n}=g.attributes,edge=new T.BufferAttribute(new Float32Array(p.count*4),4);
  const a=new T.Vector3(),b=new T.Vector3(),dir=new T.Vector3();
  const update=(j,v)=>edge.setXYZ(j,edge.getX(j)+v.x,edge.getY(j)+v.y,edge.getZ(j)+v.z);
  for(let i=0;i<g.groups[0].count;i+=3)for(let j=0;j<3;j++){
    const s=g.index.getX(i+j),t=g.index.getX(i+(j+1)%3);
    a.fromBufferAttribute(p,s);b.fromBufferAttribute(p,t).sub(a);
    update(s,b);update(t,b);
  }
  const boundary=[];
  for(let i=0;i<end;i+=2){
    dir.fromBufferAttribute(edge,i);
    // The sum is accumulated in a float32 GPU stream. Ignore residual
    // round-off where fully interior half-edges cancel.
    if(dir.lengthSq()<1e-13)continue;
    dir.cross(a.fromBufferAttribute(n,i)).normalize();
    edge.setXYZ(i,dir.x,dir.y,dir.z);edge.setXYZ(i+1,dir.x,dir.y,dir.z);
    boundary.push(new T.Vector3().fromBufferAttribute(p,i));
  }
  for(let i=0;i<end;i+=2){
    a.fromBufferAttribute(p,i);
    let d=.01;
    for(const v of boundary)d=Math.min(d,a.distanceToSquared(v));
    const mm=Math.sqrt(d)*38;
    edge.setW(i,mm);edge.setW(i+1,mm);
  }
  g.setAttribute('lipField',edge);
}

// Small slopes in the cooked film. Keep geometrical vertices and mating
// edges identical. The glazed outside and skin imprint have different
// curvature, including when two sides of a flake are nearly parallel.
function polish(g){
  if(g.userData.polished)return;
  const {position:p,normal:n}=g.attributes;
  const v=new T.Vector3(),a=new T.Vector3();
  let end=0;
  for(let i=0;i<g.groups[0].count;i++)end=Math.max(end,g.index.getX(i)+2);
  edgeField(g,end);
  for(let i=0;i<end;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),inner=i%2;
    const l=inner?51:29;
    a.set(Math.sin(l*(x+.34*y)+2*z),Math.cos(l*(y-.29*z)+3*x),Math.sin(l*z+.24*l*x));
    v.fromBufferAttribute(n,i).addScaledVector(a,inner?.021:.014).normalize();
    n.setXYZ(i,v.x,v.y,v.z);
  }
  n.needsUpdate=true;g.userData.polished=true;
}

// Adjacent child boxes in each plate's local tangent frame. The mesh
// used for drawing, physics and picking retains its original index order.
export function atlas(){
  const data=new Float32Array(2048*2048*4);
  const map=new T.DataTexture(data,2048,2048,T.RGBAFormat,T.FloatType);
  map.needsUpdate=true;
  // Keep the four texels for a pair of bounds close in texture memory.
  // Mirror the XY mapping in chipRead below.
  // Address bits, high to low: tile Y (9), tile X (9), row (2), col (2).
  function addressOf(i){
    const x=(i&3)|((i>>2)&2044);
    const y=((i>>2)&3)|((i>>11)&~3);
    return y*2048+x;
  }
  let cursor=0;
  function build(items,append=false,keepHinges=false,renderer=null,report=null){
    if(!append)cursor=0;
    // Upload whole tile rows, including the prefix shared with the
    // previous strike when appending in the middle of a tile.
    const startRow=Math.floor(cursor/8192)*4;
    const write=treeWriter(data,addressOf);
    let permanent=cursor;
    for(const {mesh,chip,part} of [...items.filter(i=>i.chip),...items.filter(i=>i.part?.attached)]){
      const g=mesh.geometry,{position}=g.attributes;
      // Rewinding trims the texture at the previous group's end.
      // Unchanged pinned triangles still point below that boundary.
      if(append&&keepHinges&&!chip&&part.reused&&g.attributes.traceInfo)continue;
      polish(g);
      const ix=g.index.array,walls=new Float32Array(position.count);
      let end=0;
      for(let j=0;j<g.groups[0].count;j++)end=Math.max(end,ix[j]);
      if(g.groups[2])walls.fill(1,end+2);
      g.setAttribute('cutFace',new T.BufferAttribute(walls,1));
      const root=cursor;
      cursor=write(g,root);
      if(report)report.fractureLoad+=fractureCost(ix.length/3);
      if(chip)permanent=cursor;
      g.setAttribute('tree',new T.BufferAttribute(new Float32Array(position.count).fill(root),1));
      // One GPU binding for address and side flag. The individual arrays
      // remain CPU-readable for geometry checks.
      const info=new T.BufferAttribute(new Float32Array(position.count*2),2);
      for(let i=0;i<position.count;i++)info.setXY(i,root,walls[i]);
      g.setAttribute('traceInfo',info);
    }
    // Rapier can produce a second cohort before the first one lands.
    // Only upload rows touched by this fracture, not a 64 MiB texture
    // every time. Fall back to a normal Three upload on other backends.
    const backend=renderer?.backend;
    const dst=backend?.isWebGPUBackend&&backend.get(map)?.texture;
    if(dst&&dst.width===2048&&dst.height===2048){
      const count=Math.ceil(cursor/8192)*4-startRow;
      if(count>0)backend.device.queue.writeTexture(
        {texture:dst,origin:[0,startRow,0]},
        data.subarray(startRow*8192,(startRow+count)*8192),
        {bytesPerRow:32768},[2048,count,1]);
    }else map.needsUpdate=true;
    const used=cursor;
    if(!keepHinges)cursor=permanent;
    return used;
  }
  return {map,build,rewind(end){cursor=end;}};
}

const read=wgslFn(`
fn chipRead(tex:texture_2d<f32>, idx:i32)->vec4f {
  let x=(idx & 3) | ((idx >> 2u) & 2044);
  let y=((idx >> 2u) & 3) | ((idx >> 11u) & -4);
  return textureLoad(tex,vec2i(x,y),0);
}`);
// Helper pixels outside the triangle still participate in derivative
// calculations. They contribute no MSAA samples to the refracted image.
const coverage=Fn(builder=>expression(builder.getBuiltin('sample_mask','candyCoverage','u32'),'uint'));
export const path=(...args)=>trace(coverage(),...args);
const trace=wgslFn(`
fn chipPath(covered:u32,tex:texture_2d<f32>, shell:texture_3d<f32>, root:f32, local:vec3f, nw:vec3f, matrix:mat4x4f, ior:f32, fallback:f32, plane:vec4f, apple:vec3f, fruit:mat4x4f, hinged:f32, eye:vec3f, viewW:f32, slope:f32)->mat3x3f {
  if(covered==0u){return mat3x3f();}
  let rot=mat3x3f(matrix[0].xyz,matrix[1].xyz,matrix[2].xyz);
  let start=i32(root+0.5);
  let tangent=chipRead(tex,start);
  let axis=chipRead(tex,start+1);
  let stop=i32(tangent.w);
  let entry=i32(axis.w);
  let basis=transpose(mat3x3f(tangent.xyz,cross(axis.xyz,tangent.xyz),axis.xyz));
  var x=local;
  var ray=transpose(rot)*refract(eye,nw,1.0/ior);
  var dist=0.0;
  var transmission=1.0;
  for(var bounce=0;bounce<min(stop,4);bounce++){
    var link=entry;
    var best=2.0;
    var winning=0;
    var uv=vec2f(0.0);
    // The boxes alone are in the local tangent frame. Transform once per
    // bounce and retain the original ray for exact triangle intersections.
    let origin=basis*x;
    let dir=basis*ray;
    let inv=select(vec3f(-1.0),vec3f(1.0),dir>=vec3f(0.0))/max(abs(dir),vec3f(0.0000001));
    // The low two bits are 0 for a pair of boxes, 1 or 2 for triangles.
    // Test both children together. Save only a second intersecting child,
    // then look for the closest exit first so best can reject distant boxes.
    // The builder bounds the stack depth. Retain the 192-box search limit.
    var stack:array<i32,24>;
    var top=0;
    var visited=0;
    for(var stepId=0;stepId<min(stop-start,192*6) && link!=0;stepId++){
      let base=(link>>2u)*2;
      let lo=chipRead(tex,base);
      let hi=chipRead(tex,base+1);
      let next=chipRead(tex,base+2);
      if((link&3)==0){
        if(visited>=192){break;}
        visited+=2;
        let other=chipRead(tex,base+3);
        let a=(lo.xyz-origin)*inv;
        let b=(hi.xyz-origin)*inv;
        let c=(next.xyz-origin)*inv;
        let d=(other.xyz-origin)*inv;
        let n0=min(a,b);
        let f0=max(a,b);
        let n1=min(c,d);
        let f1=max(c,d);
        let t0=max(max(n0.x,n0.y),max(n0.z,0.0));
        let t1=max(max(n1.x,n1.y),max(n1.z,0.0));
        // A valid exit has dot(ray,cross(u,v)) > 0. Only drop a subtree
        // when even the upper bound on that dot product is negative.
        let bound0=unpack4x8snorm(bitcast<u32>(lo.w));
        let bound1=unpack4x8snorm(bitcast<u32>(next.w));
        let hit0=(t0<=min(min(f0.x,f0.y),min(f0.z,best))) & (dot(bound0,vec4f(ray,1.0))>=0.0);
        let hit1=(t1<=min(min(f1.x,f1.y),min(f1.z,best))) & (dot(bound1,vec4f(ray,1.0))>=0.0);
        let left=hit0 & (!hit1 | (t0<=t1));
        if(hit0 & hit1){
          stack[top]=i32(select(hi.w,other.w,left));
          top++;
        }
        link=select(0,i32(select(other.w,hi.w,left)),hit0|hit1);
      }else{
        let d=x-lo.xyz;
        let u=hi.xyz;
        let v=next.xyz;
        // Advance six texels (2 per address) and decrement the count.
        link=select(link+11,0,(link&3)==1);
        let h=cross(ray,v);
        let crossD=cross(d,u);
        // Exclude parallel and back-facing triangles even on lanes
        // that evaluate all three ratios before selecting the closest.
        let det=min(dot(u,h),-1e-12);
        let s=dot(d,h)/det;
        let t=dot(ray,crossD)/det;
        let len=dot(v,crossD)/det;
        let valid=(det < -1e-12) & (s >= -0.0001) & (s <= 1.0001) &
          (t >= -0.0001) & (s+t <= 1.0001) & (len>0.000005) & (len<best);
        best=select(best,len,valid);
        uv=select(uv,vec2f(s,t),valid);
        winning=select(winning,base,valid);
      }
      if(link==0 && top>0){top--;link=stack[top];}
    }
    if(best>=2.0){
      if(bounce==0){
        let d=fallback/max(.52,abs(dot(rot*ray,nw)));
        return mat3x3f(vec3f((rot*ray).xy*d,d),vec3f(.96,0.0,0.0),vec3f(0.0));
      }
      break;
    }
    // Fetch and interpolate normals only for the winning triangle.
    let s=uv.x;
    let t=uv.y;
    var exitN=normalize(chipRead(tex,winning+3).xyz*(1.0-s-t)+chipRead(tex,winning+4).xyz*s+chipRead(tex,winning+5).xyz*t);
    x+=best*ray;
    dist+=best;
    // Very rough chipped facets may carry a smoothed normal on the
    // wrong side of the tangent. Keep the outgoing interface oriented.
    if(dot(ray,exitN)<0.0){exitN=-exitN;}
    let outRay=refract(ray,-exitN,ior);
    if(dot(outRay,outRay)>.1){
      let dir=rot*outRay;
      let world=(matrix*vec4f(x,1)).xyz;
      let rel=world-apple;
      let along=-dot(rel,dir);
      let disc=along*along-dot(rel,rel)+1.0;
      let floorT=-(dot(plane.xyz,world)-plane.w)/min(-.0001,dot(plane.xyz,dir));
      var reach=clamp(floorT,0.0,6.0);
      // Start on a bounding sphere, then use the actual coating volume
      // to find where the emerging ray meets the fruit. RGB stores the
      // tangent normal, A stores signed distance in a 0.2-unit band.
      if(hinged<0.5 && disc>-.08 && along>0.0){
        let invFruit=transpose(mat3x3f(fruit[0].xyz,fruit[1].xyz,fruit[2].xyz));
        let localDir=invFruit*dir;
        var stepT=max(0.0,along-sqrt(max(0.0,disc)));
        for(var k=0;k<3;k++){
          let at=invFruit*rel+localDir*stepT;
          let index=clamp(vec3i((at/2.4+vec3f(.5))*128.0),vec3i(0),vec3i(127));
          let info=textureLoad(shell,index,0)*2.0-vec4f(1.0);
          if(dot(info.xyz,info.xyz)>1.5){break;}
          let mid=((vec3f(index)+vec3f(.5))/128.0-vec3f(.5))*2.4;
          let gap=info.w*.2+dot(at-mid,info.xyz);
          let slope=-dot(localDir,info.xyz);
          if(slope<0.001){break;}
          stepT=max(0.0,stepT+clamp(gap/max(slope,.16),-.18,.18));
          if(abs(gap)<.006){reach=min(reach,stepT);break;}
        }
      }
      if(hinged>0.5){
        // x still lives in the plate's pre-lift frame. Its matching skin
        // position follows the fruit alone. Intersect the emerging ray
        // with the local peel tangent instead of a unit sphere.
        let skin=(fruit*vec4f(x,1)).xyz;
        let skinN=normalize((fruit*vec4f(normalize(x),0)).xyz);
        let gap=max(0.0,dot(world-skin,skinN));
        reach=clamp(gap/max(.055,-dot(dir,skinN)),0.0,.19);
        transmission*=smoothstep(-.08,.11,-dot(dir,skinN));
      }
      let travel=rot*(x-local)+dir*reach;
      // Subtract the undeviated camera ray and project at the exit depth.
      let shift=(travel.xy-eye.xy*travel.z/min(-.02,eye.z))/max(.17,viewW-slope*travel.z);
      // Exit power for unpolarised light. Entry reflection is evaluated
      // separately against the window in the fragment shader.
      let ci=max(0.0001,dot(ray,exitN));
      let ct=max(0.0001,dot(outRay,exitN));
      let rs=(ior*ci-ct)/(ior*ci+ct);
      let rp=(ci-ior*ct)/(ci+ior*ct);
      transmission*=1.0-.5*(rs*rs+rp*rp);
      // First return at the far interface, seen through the glaze
      // twice. Its window reflection travels opposite the front glint.
      let reflected=reflect(ray,exitN);
      let back=rot*refract(reflected,-(transpose(rot)*nw),ior);
      return mat3x3f(vec3f(clamp(shift,vec2f(-.91),vec2f(.91)),dist),
                      vec3f(transmission,ct,f32(bounce)),back);
    }
    ray=reflect(ray,exitN);
  }
  return mat3x3f(vec3f((rot*(x-local)).xy,max(dist,fallback)),vec3f(0.0),vec3f(0.0));
}`,[read]);
