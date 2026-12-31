import {cast} from './pursuit.js';
import {Matrix4,Ray,Vector3 as V,Vector2,Raycaster} from 'three/webgpu';

const a=new V(),b=new V(),c=new V(),point=new V(),shaft=new V();
const inverse=new Matrix4(),ray=new Ray();
const samples=new WeakMap();

// Test only the outside and cut faces of the sugar which is still attached.
// A ray hitting fruit before it reaches a panel cannot touch the far side.
// This also distinguishes tiny wedges below the original outside surface.
export function onFilm(caster,fruit,parts,limit=Infinity){
  ray.copy(caster.ray).applyMatrix4(inverse.copy(fruit.matrixWorld).invert());
  let best=limit+.00008,choice;
  for(const part of parts){
    const g=part.geometry,p=g.attributes.position,ix=g.index.array;
    if(!g.boundingBox)g.computeBoundingBox();
    if(!ray.intersectsBox(g.boundingBox))continue;
    for(const group of g.groups){
      if(group.materialIndex===1)continue;
      const end=group.start+group.count;
      for(let i=group.start;i<end;i+=3){
        a.fromBufferAttribute(p,ix[i]);b.fromBufferAttribute(p,ix[i+1]);c.fromBufferAttribute(p,ix[i+2]);
        if(!ray.intersectTriangle(a,b,c,true,point))continue;
        const distance=ray.origin.distanceTo(point);
        if(distance>=best)continue;
        best=distance;
        const uv=g.attributes.uv;
        choice={p:point.clone(),n:part.normal.clone(),zone:part.zone,strip:true,
          col:uv.getX(ix[i])*256,row:(1-uv.getY(ix[i]))*192};
      }
    }
  }
  return choice;
}

// Several surface points per piece, taken from the actual retained triangles.
// Use a central triangle rather than the barycentre of a curved, hollow sheet.
function targets(part){
  if(samples.has(part))return samples.get(part);
  const g=part.geometry,len=g.groups[0].count,p=g.attributes.position,ix=g.index.array;
  const output=[];
  const step=3*Math.max(1,Math.floor(len/96));
  for(let i=0;i<len;i+=step){
    a.fromBufferAttribute(p,ix[i]);b.fromBufferAttribute(p,ix[i+1]);c.fromBufferAttribute(p,ix[i+2]);
    const center=a.clone().add(b).add(c).multiplyScalar(1/3);
    const scale=b.sub(a).cross(c.sub(a)).length();
    if(scale<1e-13)continue;
    const n=b.normalize().clone();
    output.push({center,n,d:center.distanceToSquared(part.center)});
  }
  output.sort((a,b)=>a.d-b.d);
  samples.set(part,output);
  return output;
}

export function rotationGoal(parts,fruit,rig){
  const toward=new V(0,0,1).applyQuaternion(rig.quaternion.clone().invert());
  const angle=Math.atan2(toward.x,toward.z);
  let highest=-Infinity,goal=0;
  for(const part of parts){
    const selected=targets(part)[0];if(!selected)continue;
    shaft.copy(selected.center).applyQuaternion(fruit.quaternion);
    const delta=angle-Math.atan2(shaft.x,shaft.z);
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    const score=Math.sqrt(part.area)-.13*Math.abs(turn)+(part.base?0:.56);
    if(score>highest){highest=score;goal=turn;}
  }
  return goal;
}

export function visibleSpot(parts,fruit,camera,canvas,skin,stick,near){
  if(!parts?.length)return;
  fruit.updateWorldMatrix(true,true);camera.updateMatrixWorld();
  const {width,height,left,top}=canvas.getBoundingClientRect();
  const eye=new V(0,0,1).transformDirection(inverse.copy(fruit.matrixWorld).invert());
  const caster=new Raycaster();
  const rank=parts.map(part=>{
    const list=targets(part);
    const score=(part.base?0:.5)+.65*Math.sqrt(part.area)+.5*eye.dot(part.normal);
    return {part,list,score};
  }).sort((a,b)=>b.score-a.score);
  // On a narrow rim the centre of a healthy triangle can be less than a
  // screen pixel from a different panel. Prefer a point whose neighbourhood
  // survives input rounding and one more frame of rotation. Keep the first
  // visible sliver as a fallback if nothing wider is left.
  const probe=new Vector2();
  const margin=[[0,0],[1.5,0],[-1.5,0],[0,1.5],[0,-1.5]];
  function inside(x,y,zone){
    for(const [dx,dy] of margin){
      probe.set((Math.round(x)+dx-left)*2/width-1,1-(Math.round(y)+dy-top)*2/height);
      cast(caster,probe,camera);
      if(onFilm(caster,fruit,parts,skin(caster)?.distance)?.zone!==zone)return false;
    }
    return true;
  }
  let fallback,nearby,radius=near?.radius;
  for(const {part,list} of rank){
    for(const t of list){
      if(eye.dot(t.n)<.025)continue;
      const v=t.center.clone().applyMatrix4(fruit.matrixWorld).project(camera);
      if(Math.abs(v.x)>.98||Math.abs(v.y)>.98)continue;
      const x=left+(1+v.x)*width/2,y=top+(1-v.y)*height/2;
      // Fingertip tolerance applies to visible sugar only. Test occlusion
      // at each candidate, even for a wafer on the far silhouette.
      const distance=near?Math.hypot(near.x-x,near.y-y):0;
      if(near&&distance>radius)continue;
      if(stick.accepts(x,y))continue;
      cast(caster,new Vector2(v.x,v.y),camera);
      const skinHit=skin(caster);
      const s=onFilm(caster,fruit,parts,skinHit?.distance);
      if(s?.zone!==part.zone)continue;
      if(!near){
        const spot={x,y,zone:s.zone,p:s.p,base:part.base};
        if(inside(x,y,s.zone))return spot;
        fallback??=spot;
        continue;
      }
      nearby=s;radius=distance;
    }
  }
  return nearby??fallback;
}
