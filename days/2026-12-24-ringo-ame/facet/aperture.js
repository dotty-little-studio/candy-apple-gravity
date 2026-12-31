import {noise} from './sugar-noise.js';
import {study} from './colors/pigment.js';
import * as T from 'three/webgpu';
import {attribute,modelWorldMatrix,vec3,vec4,smoothstep,mix,abs,
  positionLocal as P} from 'three/tsl';
import {openingTime,settleTime} from './lift.js';

// The slit projects a sliver of the sun onto the skin before the plate
// leaves. Its source is the lifted edge. The receiver uses the original
// barycentric coordinates on the inner side of that very same edge.
export function aperture(age,sun,dye){
  const material=new T.MeshBasicNodeMaterial();
  material.transparent=true;material.depthWrite=false;material.side=T.DoubleSide;
  material.blending=T.AdditiveBlending;
  const side=modelWorldMatrix.mul(vec4(attribute('crackWall','vec3'),0)).xyz;
  const n=modelWorldMatrix.mul(vec4(attribute('normal','vec3'),0)).xyz;
  const lift=attribute('lift','vec4'),coords=attribute('timing','vec3');
  const dt=age.sub(lift.z),phase=smoothstep(0,openingTime,dt);
  const tilt=mix(lift.x,lift.y,phase).add(lift.w.mul(phase).mul(smoothstep(openingTime,settleTime,dt).oneMinus()));
  const gap=tilt.mul(coords.y).max(0);
  const incidence=n.dot(sun);
  const bend=side.dot(sun).negate().div(incidence.max(.28));
  const distance=coords.x;
  const foot=gap.mul(bend.mul(.43).add(.28).clamp(.12,.87)).min(.037);
  const scatter=noise(P.mul(98));
  const width=gap.mul(.16).add(.004);
  const band=abs(distance.sub(foot)).div(width).pow2().negate().exp();
  const warm=dye.mul(.54).clamp();
  const red=mix(vec3(1,.48,.29),vec3(1,.052,.018),warm);
  const horizon=smoothstep(.001,.028,gap).mul(smoothstep(-.06,.57,incidence))
    .mul(smoothstep(-.98,.26,bend).mul(.68).add(.32));
  const fading=smoothstep(0,.032,coords.z.sub(age)).mul(smoothstep(.039,.060,distance).oneMinus());
  material.colorNode=red.mul(band.mul(.84).add(.11))
    .add(vec3(.62,.39,.13).mul(band.pow(4)).mul(smoothstep(.12,.54,scatter)));
  if(study){
    const clear=vec3(1,.97,.92).mul(band.mul(.85).add(.07));
    material.colorNode=mix(study.cast(material.colorNode),clear,study.film).mul(study.sheen(incidence).oneMinus());
  }
  material.opacityNode=horizon.mul(fading).mul(scatter.mul(.24).add(.76));
  function build(net){
    if(net.strip||!net.edges||!net.states)return;
    const positions=[],normals=[],walls=[],timing=[],motion=[],indices=[];
    const temp=new T.Vector3(),p=new T.Vector3(),n=new T.Vector3();
    const arm=new T.Vector3(),tangent=new T.Vector3();
    const skin=net.inner.attributes;
    const joints=new Map();
    // Share both ends of the light strip. Offsetting each edge on its
    // own leaves gaps and adds the same light twice at every facet.
    function point(row,v){
      let end=row.get(v);
      if(!end){
        end={v,along:new T.Vector3(),smoothed:new T.Vector3(),next:[]};
        row.set(v,end);
      }
      return end;
    }
    const links=[];
    for(const {a,b,id,other} of net.edges.values()){
      if(other==null||net.lost.has(id)||net.lost.has(other))continue;
      const left=net.states[id],right=net.states[other];
      if(left===right||(!left?.joint&&!right?.joint))continue;
      if(left?.joint&&right?.joint&&left.joint===right.joint)continue;
      const state=right?.joint&&(!left?.joint||!right.attached)?right:left;
      if(!joints.has(state))joints.set(state,new Map());
      const row=joints.get(state);
      const A=point(row,net.nodes.get(a)),B=point(row,net.nodes.get(b));
      tangent.subVectors(B.v.p,A.v.p).normalize();
      if(state===left)tangent.negate();
      A.along.add(tangent);B.along.add(tangent);
      A.next.push(B);B.next.push(A);
      links.push([A,B]);
    }
    for(const [state,row] of joints){
      const {axis,angle,pivot}=state.joint;
      // The aperture has finite width. Average the tangents over the
      // neighbouring facets without moving the original edge.
      for(let k=0;k<4;k++){
        for(const end of row.values()){
          end.smoothed.copy(end.along).multiplyScalar(end.next.length);
          for(const other of end.next)end.smoothed.add(other.along);
          end.smoothed.normalize();
        }
        for(const end of row.values())end.along.copy(end.smoothed);
      }
      for(const end of row.values()){
        end.start=positions.length/3;
        const {v}=end;
        p.setScalar(0);n.setScalar(0);
        for(const [j,f] of v.src){
          p.addScaledVector(temp.fromBufferAttribute(skin.position,j),f);
          n.addScaledVector(temp.fromBufferAttribute(skin.normal,j),f);
        }
        n.normalize();
        const side=tangent.crossVectors(end.along,n).normalize();
        const lever=arm.crossVectors(axis,temp.subVectors(p,pivot)).dot(n)*Math.sin(angle);
        for(const d of [0,.060]){
          temp.copy(p).addScaledVector(n,.00048).addScaledVector(side,d);
          positions.push(temp.x,temp.y,temp.z);
          normals.push(n.x,n.y,n.z);walls.push(side.x,side.y,side.z);
          timing.push(d,lever,state.attached?1e6:state.start+.029);
          motion.push(state.from,state.to,state.liftAt,state.recoil??0);
        }
      }
    }
    for(const [{start:a},{start:b}] of links)indices.push(a,a+1,b,b,a+1,b+1);
    if(!indices.length)return;
    const g=new T.BufferGeometry();
    for(const [name,values,size] of [['position',positions,3],['normal',normals,3],
      ['crackWall',walls,3],['timing',timing,3],['lift',motion,4]])
      g.setAttribute(name,new T.Float32BufferAttribute(values,size));
    g.setIndex(indices);
    const mesh=new T.Mesh(g,material);mesh.renderOrder=1;
    return mesh;
  }
  return {material,build};
}
