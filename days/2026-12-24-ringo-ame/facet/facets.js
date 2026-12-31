import * as T from 'three/webgpu';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';
const field=new ImprovedNoise();
const V=T.Vector3;

// Continuous fracture relief across the two sides of each seam. The mid-depth
// points are shared and independent of how many triangles divide the edge.
export function facetCuts(parts,hit,seed){
  const junctions=new Map(),partial=new Set();
  const noise=(p,k)=>field.noise(k*p.x+seed*.38,k*p.y+8.39,k*p.z-.55);
  for(const part of parts)if(part.spall)
    for(const [a,b] of part.boundary){partial.add(a);partial.add(b);}
  function profile(id,p,q){
    if(junctions.has(id)){
      const v=junctions.get(id);
      return partial.has(id)?{...v,mid:p.clone().lerp(q,v.t)}:v;
    }
    const t=T.MathUtils.clamp(.5+.42*noise(p,19)+.22*noise(p,61),.16,.84);
    const mid=p.clone().lerp(q,t);
    const local=Math.exp(-p.distanceTo(hit.p)*4.2);
    const damage=T.MathUtils.clamp(.36+.36*local+.84*noise(p,13)+.36*noise(p,46),.04,1);
    if(!partial.has(id)){
      // Coherent shear, projected parallel to the skin, vanishes at both lips.
      const slip=new V(noise(mid,29),noise(mid,35),noise(mid,43));
      slip.projectOnPlane(q.clone().sub(p).normalize());
      mid.addScaledVector(slip,Math.min(.006,p.distanceTo(q)*.31)*(.36+damage));
    }
    const value={mid,t,damage};
    junctions.set(id,value);return value;
  }
  for(const part of parts){
    if(part.reused)continue;
    const g=part.geometry,wall=g.groups[2],attrs=g.attributes;
    const count=part.skinCount??attrs.position.count-4*part.boundary.length;
    const end=count+part.boundary.length*12;
    const damage=new Float32Array(end);
    if(!wall){g.setAttribute('bruise',new T.BufferAttribute(damage,1));continue;}
    const indices=new Uint32Array(wall.start+end-count);
    indices.set(g.index.array.subarray(0,wall.start));
    const read=i=>new T.Vector3().fromBufferAttribute(attrs.position,i);
    const skin=new Map();
    let index=0;
    if(!part.direct)for(const tris of part.surfaces)for(const id of tris)if(!skin.has(id)){skin.set(id,index);index+=2;}
    const sides=[],adj=new Map();
    for(let j=0;j<part.boundary.length;j++){
      const [s,t]=part.boundary[j],first=count+4*j;
      const A=read(first),B=read(first+1),C=read(first+2),D=read(first+3);
      const left=profile(t,A,D),right=profile(s,B,C);
      const axis=B.clone().sub(A).cross(D.clone().sub(A)).normalize();
      const length=A.distanceTo(B);
      sides.push({s,t,points:[A,B,C,D,left.mid,right.mid],left,right,axis,length});
      for(const id of [s,t]){
        if(!adj.has(id))adj.set(id,[]);
        adj.get(id).push(j);
        const k=part.direct?2*id:skin.get(id),d=junctions.get(id).damage;
        damage[k]=d;damage[k+1]=.75*d;
      }
    }
    // Save the corners above before expanding in-place on the fixed skin.
    for(const name of ['position','normal','uv','filmMM']){
      const a=attrs[name];
      if(a.count===end)continue;
      const out=new Float32Array(end*a.itemSize);
      out.set(a.array.subarray(0,count*a.itemSize));
      g.setAttribute(name,new T.BufferAttribute(out,a.itemSize));
    }
    let cursor=count,visit=0;
    const seen=new Uint32Array(sides.length),ids=[],dist=[];
    // Average by physical distance along the cut, not triangle count.
    // Keep real corners sharp, including the narrow tips of the plates.
    function wallNormal(id,side){
      const sum=new V();
      visit++;ids.push(id);dist.push(0);
      while(ids.length){
        const at=ids.pop(),d=dist.pop();
        for(const j of adj.get(at)){
          const a=sides[j];
          if(seen[j]===visit||a.axis.dot(side.axis)<-.12)continue;
          seen[j]=visit;
          const until=Math.min(.046,d+a.length);
          sum.addScaledVector(a.axis,(until-d)*Math.exp(-d*34));
          if(until<.046){ids.push(a.s===at?a.t:a.s);dist.push(until);}
        }
      }
      return sum.lengthSq()>1e-16?sum.normalize():side.axis;
    }
    const n=new V(),facet=new V();
    const layouts=[[[0,1,5],[0,5,4],[4,5,3],[3,5,2]],[[0,1,4],[4,1,5],[4,5,2],[4,2,3]]];
    for(const side of sides){
      const {s,t,points,left,right}=side;
      const [A,B,C,D]=points;
      const h=A.distanceTo(D)*38,h2=B.distanceTo(C)*38;
      const ends=[wallNormal(t,side),wallNormal(s,side)];
      // Same diagonal on both mating pieces, even with reversed winding.
      const flip=(s<t)!==(noise(left.mid,27)+noise(right.mid,27)>0);
      const tris=layouts[+flip];
      for(const tri of tris){
        T.Triangle.getNormal(points[tri[0]],points[tri[1]],points[tri[2]],facet);
        for(const i of tri){
          const x=+(i===1||i===2||i===5),p=points[i],v=x?right:left;
          const y=i<2?0:i<4?1:v.t;
          n.copy(ends[x]).lerp(facet,.018+.074*v.damage).normalize();
          indices[wall.start+cursor-count]=cursor;
          attrs.filmMM.setX(cursor,x?h2:h);attrs.uv.setXY(cursor,x,y);
          attrs.position.setXYZ(cursor,p.x,p.y,p.z);attrs.normal.setXYZ(cursor,n.x,n.y,n.z);
          damage[cursor++]=v.damage*(.82+.51*noise(p,75));
        }
      }
    }
    g.setAttribute('bruise',new T.BufferAttribute(damage,1));
    g.setIndex(new T.BufferAttribute(indices,1));
    wall.count=end-count;
  }
}
