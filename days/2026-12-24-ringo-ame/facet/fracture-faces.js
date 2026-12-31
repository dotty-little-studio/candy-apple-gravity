import * as T from 'three/webgpu';
import {Fn,attribute,normalLocal,positionLocal,uniform,smoothstep} from 'three/tsl';
import {openingTime} from './lift.js';

// Two small inclined faces meet along the actual fracture. Use the coating's
// optical graph directly, including its IOR, bubbles, window and absorption.
// The vertices collapse onto the cut outside its lifetime. The detached
// pieces already have their own full-depth walls.
export function fractureFaces(coating){
  const age=uniform(0);
  const material=new T.MeshBasicNodeMaterial();
  material.colorNode=coating.colorNode;
  material.positionNode=Fn(()=>{
    const timing=attribute('timing','vec3'),arm=attribute('crackArm','vec4');
    const turn=attribute('crackTurn','vec4'),axis=turn.xyz;
    const angle=smoothstep(0,openingTime,age.sub(arm.w)).mul(turn.w);
    const rotate=v=>v.add(axis.cross(v).mul(angle.sin()))
      .add(axis.cross(axis.cross(v)).mul(angle.cos().oneMinus()));
    const amount=smoothstep(0,.0035,age.sub(timing.x)).mul(smoothstep(0,.011,timing.y.sub(age)));
    const p=positionLocal.add(attribute('relief','vec3').mul(amount));
    normalLocal.assign(rotate(normalLocal));
    return rotate(p.sub(arm.xyz)).add(arm.xyz);
  })();
  function build(net){
    const mesh=new T.Mesh(bevelGeometry(net),material);
    mesh.renderOrder=1;
    return mesh;
  }
  return {material,age,build};
}

// Keep the bubble coordinates continuous over the welded meridian.
function chart(v){
  if(v.x!=null)return [v.x/(2*Math.PI)+74/256,1-(85-v.y/.017)/192];
  if(!v.src)return [.5-Math.atan2(v.p.z,v.p.x)/(2*Math.PI),1-162/192];
  const first=v.src[0][0]%257;
  let x=first,y=0;
  for(const [id,w] of v.src){
    const d=id%257-first;
    x+=(d-256*Math.round(d/256))*w;
    y+=Math.floor(id/257)*w;
  }
  return [x/256,1-y/192];
}

export function bevelGeometry(net){
  const positions=[],normals=[],uv=[],relief=[],arm=[],turn=[],times=[],indices=[];
  const tangent=new T.Vector3(),across=new T.Vector3(),origin=new T.Vector3();
  const normal=new T.Vector3(),offset=new T.Vector3();
  for(const s of net.seams){
    const a=s.p??net.nodes.get(s.a),b=s.q??net.nodes.get(s.b);
    tangent.subVectors(b.p,a.p);
    if(tangent.lengthSq()<1e-14||!(s.stress>0))continue;
    tangent.normalize();
    const left=chart(a),right=chart(b);
    right[0]-=Math.round(right[0]-left[0]);
    const load=Math.sqrt(Math.min(1,s.stress));
    const span=load*(s.type==='main'?.006:s.type==='branch'?.004:.0025);
    const swing=s.swing;
    const begin=s.was>.001?-.12:s.begin;
    const end=s.was>.001?begin:s.until??begin;
    const first=positions.length/3;
    for(const v of [a,b]){
      const tex=v===a?left:right;
      origin.copy(v.p);
      across.crossVectors(tangent,v.n).normalize();
      if(swing){
        const {pivot,axis,angle}=swing.joint;
        origin.sub(pivot).applyAxisAngle(axis,angle*swing.from).add(pivot);
      }
      // The gap is sub-millimetric. Cap the rise by the measured local
      // depth of the sugar. No random highlights or surface ink.
      const height=Math.min(span*.49*load,(v.depth??1)*.12/38);
      for(const sign of [-1,1]){
        normal.copy(v.n).addScaledVector(across,sign*height/span).normalize();
        if(swing)normal.applyAxisAngle(swing.joint.axis,swing.joint.angle*swing.from);
        for(const peak of [false,true]){
          if(peak)offset.copy(v.n).multiplyScalar(height);
          else offset.copy(across).multiplyScalar(sign*span);
          if(swing){
            const {pivot,axis,angle}=swing.joint;
            offset.applyAxisAngle(axis,angle*swing.from);
            arm.push(pivot.x,pivot.y,pivot.z,swing.liftAt);
            turn.push(axis.x,axis.y,axis.z,angle*(swing.to-swing.from));
          }else{arm.push(0,0,0,0);turn.push(0,0,0,0);}
          positions.push(origin.x,origin.y,origin.z);
          normals.push(normal.x,normal.y,normal.z);
          relief.push(offset.x,offset.y,offset.z);
          uv.push(tex[0],tex[1]);
          times.push(v===a?begin:end,s.end,0);
        }
      }
    }
    const j=first;
    indices.push(j,j+1,j+4,j+4,j+1,j+5,j+2,j+6,j+3,j+3,j+6,j+7);
  }
  const g=new T.BufferGeometry();
  for(const [name,data,n] of [['position',positions,3],['normal',normals,3],['uv',uv,2],
    ['relief',relief,3],['crackArm',arm,4],['crackTurn',turn,4],['timing',times,3]]){
    g.setAttribute(name,new T.Float32BufferAttribute(data,n));
  }
  g.setIndex(indices);
  return g;
}
