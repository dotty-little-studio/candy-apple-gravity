import * as T from 'three/webgpu';
import {attribute,mix,modelWorldMatrix,positionLocal,smoothstep,vec3,vec4} from 'three/tsl';
import {mulberry32} from '../../../shared/random.js';
import {openingTime,settleTime} from './lift.js';
import {edge} from './contour.js';

const pulse=.021,linger=.174;
const {smoothstep:ramp}=T.MathUtils;

// A brief addition to the reflected light. Never write depth, tint the
// coating, or change the normals that determine the appearance at rest.
export function impactLight(age,daylight){
  const material=new T.MeshBasicNodeMaterial();
  material.transparent=true;
  material.blending=T.AdditiveBlending;
  material.depthWrite=false;
  material.side=T.DoubleSide;
  const arm=attribute('crackArm','vec4'),turn=attribute('crackTurn','vec4');
  const lift=age.sub(arm.w);
  const rebound=attribute('recoil','float').mul(smoothstep(openingTime,settleTime,lift).oneMinus());
  const angle=smoothstep(0,openingTime,lift).mul(turn.w.add(rebound));
  material.positionNode=positionLocal.add(arm.xyz.mul(angle.cos().sub(1))).add(turn.xyz.mul(angle.sin()));
  const t=attribute('timing','vec3'),profile=attribute('uv','vec2');
  const dt=age.sub(t.x);
  const wall=modelWorldMatrix.mul(vec4(attribute('crackWall','vec3'),0)).xyz;
  const facing=wall.dot(daylight);
  const x=profile.x.mul(facing.mul(12).clamp(-1,1));
  const glint=smoothstep(-.001,.002,dt).mul(smoothstep(.006,pulse,dt).oneMinus())
    .mul(smoothstep(-.12,.33,x)).mul(smoothstep(.57,1,x).oneMinus())
    .mul(facing.abs().mul(.55).add(.55));
  const grain=smoothstep(-.003,.002,dt).mul(smoothstep(.028,linger,dt).oneMinus())
    .mul(smoothstep(.29,1,profile.x).oneMinus());
  material.colorNode=vec3(1,.89,.79);
  material.opacityNode=mix(glint,grain,profile.y).mul(t.z).mul(smoothstep(0,.009,t.y.sub(age)));
  return {material,build(net){
    const g=impactGeometry(net);
    if(!g)return;
    const mesh=new T.Mesh(g,material);
    mesh.renderOrder=3;
    mesh.frustumCulled=false;
    return mesh;
  }};
}

// The cutter appends cells. A new patch owns the tips it grew, whereas
// splitting an existing plate only creates light along its new boundary.
// The age alone is ambiguous when two taps land in a single tick.
function advancing(net,s,first){
  if(net.strip)return s.onLip?s.fresh:s.begin>=0;
  if(!first)return false;
  if(!net.stats.recut)return (s.patch??s.scoreOwner)===first.patch;
  if(s.a==null)return false;
  const border=net.edges.get(edge(s.a,s.b));
  return border?.id===first.id||border?.other===first.id;
}

// The cloud is a few tiny irregular facets inside intact triangles, never
// an expanding sprite over the exposed fruit. At a peel use the first
// junction in the two surviving panels, not the centre of the missing part.
function contact(net,first){
  if(net.strip){
    const lip=net.seams.find(s=>s.onLip&&s.fresh);
    if(!lip){
      // Pulling an already raised piece need not score a neighbouring panel.
      const pin=net.parts.find(p=>p.pin&&p.joint);
      if(!pin)return;
      return {point:net.hit.p,seed:pin.id,at:0,until:pin.start,faces:[pin.surfaces[0]],swing:pin};
    }
    const panels=net.held.filter(p=>p.unbroken&&p.boundary.some(([a,b])=>a===lip.a||b===lip.a));
    return {point:net.nodes.get(lip.a).p,seed:lip.a,at:lip.begin,until:lip.end,
      faces:panels.map(p=>p.surfaces[0])};
  }
  const cell=net.cells[net.hit.lip]??first??net.cells.findLast(c=>c.patch&&
    net.states[c.id]?.joint&&c.patch.p.distanceToSquared(net.hit.p)<.074**2);
  const swing=cell&&net.states[cell.id];
  if(!swing?.joint)return;
  const point=first&&!net.stats.recut?first.patch.p:net.hit.p;
  return {point,seed:cell.patch.seed,at:0,until:swing.attached?linger:swing.start,faces:[cell.tris],swing};
}

export function impactGeometry(net){
  const {hit,nodes}=net;
  if(!hit.press||hit.fromTurn||hit.foot||net.stats.foot)return;
  const strength=ramp(hit.force,.5,1.56),wave=ramp(hit.force,.88,1.55);
  const position=[],timing=[],uv=[],arms=[],turns=[],recoil=[],walls=[],indices=[];
  const point=new T.Vector3(),lever=new T.Vector3(),side=new T.Vector3(),wall=new T.Vector3();
  let last=0;
  // Store the perpendicular arm and its tangent for the same hinge motion
  // as the solid. A free chip takes over at its real release time.
  function vertex(p,n,height,swing,at,until,energy,x,fleck){
    point.copy(p).addScaledVector(n,height);
    if(swing){
      const {pivot,axis,angle}=swing.joint;
      point.sub(pivot).applyAxisAngle(axis,angle*swing.from);
      lever.copy(point).addScaledVector(axis,-point.dot(axis));
      side.crossVectors(axis,lever);
      arms.push(lever.x,lever.y,lever.z,swing.liftAt);
      turns.push(side.x,side.y,side.z,angle*(swing.to-swing.from));
      point.add(pivot);
    }else{arms.push(0,0,0,0);turns.push(0,0,0,0);}
    recoil.push(swing?.recoil?swing.joint.angle*swing.recoil:0);
    position.push(point.x,point.y,point.z);
    timing.push(at,until,energy);
    uv.push(x,fleck);
    walls.push(wall.x,wall.y,wall.z);
    last=Math.max(last,Math.min(at+(fleck?linger:pulse),until));
  }

  const added=net.stats.newRegions?net.cells[net.cells.length-net.stats.newRegions]:null;
  const mark=contact(net,added);
  if(mark){
    const {point:root,at,until,seed,swing}=mark;
    const rng=mulberry32(seed+603),r2=(.041+.038*strength)**2;
    const candidates=[];
    for(const tris of mark.faces)for(let i=0;i<tris.length;i+=3){
      const a=nodes.get(tris[i]),d=a.p.distanceToSquared(root);
      if(d<r2&&rng()>d/r2)candidates.push([a,nodes.get(tris[i+1]),nodes.get(tris[i+2])]);
    }
    for(let i=0;i<Math.min(12+48*strength,candidates.length);i++){
      const k=i+Math.floor(rng()*(candidates.length-i));
      const [a,b,c]=candidates[k];candidates[k]=candidates[i];
      const onset=at-.004+.011*rng();
      const energy=(.32+.68*strength)*(.38+.62*rng());
      const first=position.length/3;
      // Scatter soft-edged slivers independently of the tessellation.
      // Clip each ray to its triangle in barycentric coordinates.
      const u=.16+.42*rng(),v=(1-u)*(.21+.57*rng()),phase=rng()*Math.PI;
      const sample=(x,y,r)=>{
        const blend=k=>a[k].clone().multiplyScalar(1-x-y).addScaledVector(b[k],x).addScaledVector(c[k],y);
        vertex(blend('p'),blend('n').normalize(),.0017,swing,onset,until,energy,r,1);
      };
      sample(u,v,0);
      for(let j=0;j<4;j++){
        const theta=phase+j*Math.PI/2+.36*rng(),dx=Math.cos(theta),dy=Math.sin(theta);
        const limit=1/Math.max(-dx/u,-dy/v,(dx+dy)/(1-u-v));
        const r=Math.min(limit,(j%2?.24:.53)*(.58+.84*rng()));
        sample(u+dx*r,v+dy*r,1);
        indices.push(first,first+1+j,first+1+(j+1)%4);
      }
    }
  }

  const tangent=new T.Vector3(),offset=new T.Vector3();
  if(wave>0)for(const s of net.seams){
    if(s.type==='support'||s.type==='crush'||!(s.stress>0)||!advancing(net,s,added))continue;
    const finish=s.until??s.begin;
    if(Math.min(s.begin,finish)>=s.end||Math.max(s.begin,finish)<-pulse)continue;
    const a=s.p??nodes.get(s.a),b=s.q??nodes.get(s.b);
    tangent.subVectors(b.p,a.p).normalize();
    const load=Math.sqrt(Math.min(1,s.stress));
    const width=(s.type==='main'?.012:s.type==='branch'?.0085:.006)*load;
    const energy=wave*load*(net.strip&&!s.onLip?.42:1.15);
    const first=position.length/3;
    for(const v of [a,b]){
      wall.crossVectors(tangent,v.n).normalize();
      for(const sign of [-1,1]){
        offset.copy(v.p).addScaledVector(wall,sign*width);
        vertex(offset,v.n,.0032,s.swing,v===a?s.begin:finish,s.end,energy,sign,0);
      }
    }
    indices.push(first,first+1,first+2,first+2,first+1,first+3);
  }
  if(!indices.length||last<=0)return;
  const g=new T.BufferGeometry();
  for(const [name,data,n] of [['position',position,3],['timing',timing,3],['uv',uv,2],
    ['crackArm',arms,4],['crackTurn',turns,4],['crackWall',walls,3],['recoil',recoil,1]]){
    g.setAttribute(name,new T.Float32BufferAttribute(data,n));
  }
  g.setIndex(indices);
  g.userData.until=last;
  return g;
}
