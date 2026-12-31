import {secondarySurface} from './return-surface.js';
import {feedback} from './rebound.js';
import R from '@dimforge/rapier3d-compat';
import {Vector3 as V,Quaternion as Q,MathUtils} from 'three/webgpu';
import {mulberry32} from '../../../shared/random.js';
import {sheetContact,settle,priorRest,supportStack,bear,disturb,transfer,seatEdge} from './rest.js';
import {yaw,heading,deltaAngle} from './turn.js';
import {liftValue} from './lift.js';
import {curvedHulls} from './meridian.js';
import {flightProfile,freeImpulse,lightTouch,coast} from './floating.js';
import {orbitStep,coastOrbit,towSample,expansion} from './orbits.js';
import {encounters as orbitalContacts} from './orbit-contact.js';
import {readFlow} from './flow.js';
import {supportAt,catchShards} from './landing-plane.js';
import {pullAt,fallVelocity,liftVelocity} from './stage.js';
import {skewer} from './skewer.js';
import {tableImpacts} from './table-impacts.js';
import {seatPile} from './seat.js';

export const ready=R.init();
export const hz=360, duration=1.6;
export const gravity=9.80665/.038;
export function floorHeight(outer){
  outer.computeBoundingBox();
  return outer.boundingBox.min.y;
}
const copy=x=>new V().copy(x), quat=x=>new Q().copy(x);
const identity=new Q(), zero=new V();

// Signed tetrahedra integrated about a nearby point (thin chips lose
// precision about the world origin). Length unit 38 mm, mass unit gram.
// Use diagonal moments in the rest frame; omit the off-diagonal products.
export function properties(g,density,optionalSplit=false){
  const p=g.attributes.position,ix=g.index.array;
  const o=new V().fromBufferAttribute(p,0),a=new V(),b=new V(),c=new V(),tmp=new V();
  const center=new V(),sum=new V();
  let volume=0;
  for(let k=0;k<ix.length;k+=3){
    a.fromBufferAttribute(p,ix[k]).sub(o);b.fromBufferAttribute(p,ix[k+1]).sub(o);
    c.fromBufferAttribute(p,ix[k+2]).sub(o);
    const v=a.dot(tmp.crossVectors(b,c))/6;
    volume+=v;
    center.addScaledVector(tmp.copy(a).add(b).add(c),v/4);
    for(const key of ['x','y','z']){
      const x=a[key],y=b[key],z=c[key];
      sum[key]+=v*(x*x+y*y+z*z+x*y+y*z+x*z)/10;
    }
  }
  if(!Number.isFinite(volume))throw Error('破片の体積が不正です');
  if(Math.abs(volume)<1e-14){
    if(optionalSplit)return null;
    throw Error('零体積の破片');
  }
  const mass=Math.abs(volume)*3.8**3*density;
  center.divideScalar(volume);
  sum.divideScalar(volume).sub(tmp.copy(center).multiply(center)).multiplyScalar(mass);
  const inertia=new V(sum.y+sum.z,sum.x+sum.z,sum.x+sum.y).max(new V().setScalar(mass*1e-7));
  return {mass,center:center.add(o),inertia};
}
function hullPoints(g,center,shrink){
  const pos=g.attributes.position;
  const coords=[],v=new V(),stride=Math.max(1,Math.floor(pos.count/170));
  for(let i=0;i<pos.count;i+=stride){
    v.fromBufferAttribute(pos,i).sub(center).multiplyScalar(shrink);
    coords.push(v.x,v.y,v.z);
  }
  return new Float32Array(coords);
}
function hull(g,center,shrink){
  return R.ColliderDesc.convexHull(hullPoints(g,center,shrink))??R.ColliderDesc.ball(.012);
}
// Keep the same sampled points on rewind. No need to retain the full
// subdivided surfaces, highlight buffers or BVH for every old touch.
export function lipSnapshot(parts){
  const held=[];
  for(const part of parts){
    if(!part.attached||!part.joint||part.to<=.08)continue;
    const {id,joint,center,from,to,recoil,liftAt}=part;
    const clouds=part.meridian?curvedHulls(part,center):[hullPoints(part.geometry,center,.988)];
    for(const points of clouds)held.push({id,joint,center,from,to,recoil,liftAt,points});
  }
  return held;
}
// Keep the actual extrema instead of passing hundreds of mostly
// coplanar vertices to each persistent pair. The two tangent cones
// also capture thickness on a narrow wedge, including its sharp tip.
const directions=Array.from({length:24},(_,k)=>{
  const y=1-2*(k+.5)/24,r=Math.sqrt(1-y*y),t=k*2.3999632297;
  return new V(r*Math.cos(t),y,r*Math.sin(t));
});
function supportHull(part,center){
  const g=part.geometry,p=g.attributes.position.array;
  const end=part.supportFloats??p.length,extremes=new Set();
  const support=d=>{
    let best=-Infinity,winner=0;
    for(let i=0;i<end;i+=3){
      const score=p[i]*d.x+p[i+1]*d.y+p[i+2]*d.z;
      if(score>best){winner=i;best=score;}
    }
    extremes.add(winner);
  };
  for(const d of directions)support(d);
  support(part.normal);support(part.normal.clone().negate());
  const pts=[],v=new V();
  for(const i of extremes){
    v.fromArray(p,i).sub(center).multiplyScalar(.997);
    pts.push(v.x,v.y,v.z);
  }
  return (pts.length>=12&&R.ColliderDesc.convexHull(new Float32Array(pts)))||hull(g,center,.994);
}
// Thin, tapered edges can slip below the collision proxy during one step.
// Resolve the residual depth using support of the full rendered mesh.
function support(chip,q){
  const up=new V(0,1,0).applyQuaternion(q.clone().invert());
  const a=chip.part.geometry.attributes.position.array;
  // The folded foot has intermediate wall vertices. Other pulled panels
  // duplicate the front and back positions exactly on their cut faces.
  const end=chip.part.supportFloats??a.length;
  let lo=Infinity;
  for(let j=0;j<end;j+=3)lo=Math.min(lo,up.x*a[j]+up.y*a[j+1]+up.z*a[j+2]);
  return lo-up.dot(chip.m.center);
}
function snapshot(body){
  return {p:copy(body.translation()),q:quat(body.rotation())};
}
export function sample(track,time,object,center){
  // r187 slerp chooses its normalization branch from the next rotation
  // even at t=0. Sample a whole tick independently of the future pose.
  const raw=time*hz,nearest=Math.round(raw);
  const x=MathUtils.clamp(Math.abs(raw-nearest)<1e-7?nearest:raw,0,track.length-1),k=Math.floor(x);
  const a=track[k],b=track[k+1]??a;
  if(x===k)object.quaternion.copy(a.q).normalize();
  else object.quaternion.slerpQuaternions(a.q,b.q,x-k).normalize();
  object.position.lerpVectors(a.p,b.p,x-k);
  if(center)object.position.sub(copy(center).applyQuaternion(object.quaternion));
}

// A local fracture releases a fan along the lip. Speed depends on the
// actual mass and span, never on the current zoom or screen coordinates.
// The swipe biases the fan. Edges on its opposite side can still recoil.
function launch(part,hit,force,m,n,q,rnd){
  const along=new V(n.z,0,-n.x).normalize();
  if(part.meridian){
    // A long piece carries more sugar. Send it mostly outwards with a
    // slight turn about the last seam instead of throwing it end over end.
    const radial=copy(m.center).setY(0).normalize().applyQuaternion(q);
    const sweep=copy(part.joint.axis).applyQuaternion(q).cross(radial);
    const dir=radial.addScaledVector(sweep,.63+.31*rnd());
    dir.y+=.96+.26*part.meridian+.14*rnd();
    // A piece sheared from the end of a curved plate opens away
    // from the still rising sheet along their shared tangent.
    if(part.split&&part.origin){
      const gap=copy(m.center).sub(part.origin).applyQuaternion(q);
      dir.addScaledVector(gap.projectOnPlane(n).normalize(),part.kind==='wing'?.65:.25);
    }
    const speed=(part.peel?10.7:17.5)*MathUtils.clamp((1/m.mass)**.22,.72,1.12);
    return {impulse:dir.normalize().multiplyScalar(speed*m.mass*force**.28),spin:2.7+1.3*rnd()};
  }
  // The body already inherits the rotational velocity at its centre.
  // Only a small outward release from the bent lip is added to that.
  if(part.base){
    const v=n.clone().setY(0).normalize().addScaledVector(along,(rnd()-.5)*.78);
    v.y=part.brim?.28+.51*rnd():part.haunch?.08+.23*rnd():.04+.10*rnd();
    const speed=part.brim?9.8+4.7*rnd():part.haunch?7.9+4.2*rnd():4.2+2.9*rnd();
    const tumble=part.brim?24+29*rnd():part.haunch?15+18*rnd():5+7*rnd();
    return {impulse:v.multiplyScalar(m.mass*speed*force**.36),spin:tumble};
  }
  if(part.strip&&!part.fleck){
    if(part.crown||part.center.y>.58){
      const v=new V(part.center.x,0,part.center.z).normalize().applyQuaternion(q);
      v.multiplyScalar(part.crown?9.1:7.3);
      v.y=part.crown?15.8:8.4;
      return {impulse:v.multiplyScalar(m.mass),spin:4+5*rnd()};
    }
    const v=n.clone().addScaledVector(copy(hit.shear).applyQuaternion(q),hit.drag?.88:.44);
    v.y+=.18;
    return {impulse:v.normalize().multiplyScalar(m.mass*(3.7+2.4*rnd())*force**.36),spin:7+9*rnd()};
  }
  if(hit.fromTurn)return {impulse:copy(n).multiplyScalar(m.mass*(.23+.42*rnd())),spin:2+3*rnd()};
  if(part.foot){
    const v=copy(n).addScaledVector(along,.8*rnd()-.4);
    const fine=part.foot.length<11;
    v.y=fine?.35+.79*rnd():.18+.48*rnd();
    return {impulse:v.multiplyScalar(m.mass*(fine?5.1+4.3*rnd():2.1+rnd()*2.1)*force**.44),spin:fine?38+47*rnd():10+15*rnd()};
  }
  const up=n.clone().cross(along);
  const delta=copy(m.center).sub(part.origin).applyQuaternion(q);
  const swipe=copy(hit.shear).applyQuaternion(q);
  const flick=hit.flick??0;
  const branch=copy(part.axis).applyQuaternion(q);
  const split=delta.dot(along)+.27*delta.dot(branch)*branch.dot(along);
  const bias=.42*swipe.dot(along)+MathUtils.clamp(split*7,-.68,.68);
  if(part.kind==='dust'){
    // Crushed sugar sheds its speed close to the strike. Keep the grains
    // on the same gravity and contact solver as the large curved plates.
    const dir=copy(n).addScaledVector(along,(rnd()-.5)*3).addScaledVector(up,1.75*rnd()-.34)
      .addScaledVector(swipe,.31+flick*.81).normalize();
    return {impulse:dir.multiplyScalar(m.mass*(6+10*rnd())*force**.4),spin:51+65*rnd()};
  }
  const broad=part.kind==='plate'||part.kind==='wing';
  const radial=part.normal.x;
  const offAxis=radial>.34||radial<-.06;
  const sign=broad&&offAxis&&flick<.35?Math.sign(radial):Math.sign(rnd()*2-1+bias+flick*swipe.dot(along))||1;
  const fine=part.kind==='grit';
  const size=Math.sqrt(part.area)*38;
  const scale=MathUtils.clamp((.008/m.mass)**.11,.77,1.29)*force**.31;
  const plate=part.kind==='plate';
  const speed=(broad?(plate?19.8:16.7)+3.3*rnd():fine?10.9+4.5*rnd():12.6+5.7*rnd())*scale;
  const rim=part.kind==='rim';
  const pitch=broad?(plate?.72:.44)+.3*rnd():
    rim?.31+.91*rnd()+.12*swipe.dot(up):(rnd()<.16?-.34:.46)+.81*rnd()+.2*swipe.dot(up);
  const direction=copy(n).multiplyScalar(.28+.4*rnd())
    .addScaledVector(up,Math.sin(pitch)).addScaledVector(along,sign*Math.cos(pitch))
    .addScaledVector(swipe,.13+flick*(broad?1.29:.92)).normalize();
  // A few light flakes are flicked upwards by the flexing edge. Keep
  // their momentum biased along that edge, in the same local frame.
  if(rim&&size<2.85){
    direction.addScaledVector(up,.34).normalize();
  }
  const spin=(.81+.58*rnd())*MathUtils.clamp(108/(1+size*.62),12,92)*(plate?.67:1);
  if(hit.press){
    // In a flick the tangential component follows the actual screen
    // stroke. Keep enough normal speed to clear the curved fruit.
    if(flick>0){
      const tangent=swipe.clone().projectOnPlane(n).normalize();
      const fan=copy(n).addScaledVector(tangent,broad?2.25:1.64)
        .addScaledVector(up,.27+(rnd()-.5)*(broad?.38:1.36)).normalize();
      direction.lerp(fan,Math.sqrt(flick)*.95).normalize();
    }
    const kick=part.following?.55:part.peel?.63:force<1.31?.69:.97;
    let gain=kick+flick*(part.peel?.48:.27),twist=.87+flick*.62;
    if(part.split&&part.kind==='wing'){
      // The leading wedge rotates out before the heavier trailing panel.
      // A steeper departure keeps the two edges from flying in lockstep.
      const side=copy(n).cross(branch).normalize();
      if(side.y<0)side.negate();
      direction.addScaledVector(side,.83).addScaledVector(n,.36).normalize();
      twist*=1.36;
    }else if(plate&&part.connected){
      direction.lerp(n,.48).normalize();gain*=.59;twist*=.68;
    }else if(part.drop){
      // A piece shielded by the broad plate loses most of the kick.
      direction.lerp(n,.8).normalize();gain*=.22;twist*=.54;
    }else if(!broad){
      direction.addScaledVector(branch,MathUtils.clamp(delta.dot(branch)*4,-.45,.45)).normalize();
    }
    return {impulse:direction.multiplyScalar(speed*m.mass*gain),spin:spin*twist};
  }
  return {impulse:direction.multiplyScalar(speed*m.mass*(rim?1.1:1)),spin};
}

// Subtract mass and principal moments about a common origin. The film
// still on the fruit is exactly the original shell less all freed pieces.
// This saves integrating the intact 190k-triangle surface on every touch.
export function subtract(a,b){
  const mass=a.mass-b.mass;
  const center=copy(a.center).multiplyScalar(a.mass).addScaledVector(b.center,-b.mass).divideScalar(mass);
  const inertia=copy(a.inertia).sub(b.inertia);
  for(const [m,p] of [[a.mass,a.center],[-b.mass,b.center],[-mass,center]]){
    const {x,y,z}=p;
    inertia.x+=m*(y*y+z*z);inertia.y+=m*(z*z+x*x);inertia.z+=m*(x*x+y*y);
  }
  return {mass,center,inertia};
}

export function filmMass(inner,outer){
  return subtract(properties(outer,1.49),properties(inner,1.49));
}

// One world for the lifetime of this apple. An epoch is an integer tick
// of that world, shared by delayed releases, bodies and contact events.
export function arena(inner,stickX,floor,initial=null,previous=null,settled=[],outer=null){
  const world=new R.World({x:0,y:-gravity,z:0});
  world.numSolverIterations=8;
  world.maxCcdSubsteps=3;
  world.timestep=1/hz;
  const events=new R.EventQueue(true);
    const desc=()=>R.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(.38);
    const fruit=world.createRigidBody(desc()),bodies=[fruit],chips=[];
    const table=world.createCollider(R.ColliderDesc.cuboid(60,.5,60).setTranslation(0,floor-.5,0)
      .setFriction(.54).setRestitution(.15));
    // Preserve the local tabletop manifolds until something approaches
    // its rim. From then on the same collider supports every X/Z, including
    // the loose handle, with the same friction, contact events and height.
    let unbounded=false;
    function cover(p){
      if(unbounded||Math.max(Math.abs(p.x),Math.abs(p.z))<54)return;
      table.setShape(new R.HalfSpace({x:0,y:1,z:0}));
      unbounded=true;
      if(gScale>0)table.setTranslation({x:0,y:planeY,z:0});
    }
    // Flat footprint beneath the rolled rim. Its sugar mass is already in the coating.
    const foot=world.createCollider(R.ColliderDesc.cylinder(.043,.707)
      .setTranslation(-.037,floor+.043,.009).setMass(0).setFriction(.65)
      .setRestitution(0).setRestitutionCombineRule(R.CoefficientCombineRule.Min),fruit);
    const physical=c=>c.setFriction(.46).setRestitution(.33);
    const measured=(c,m,center=m.center)=>c.setMassProperties(m.mass,center,m.inertia,identity);
    if(previous){
      fruit.setTranslation(previous.p,true);fruit.setRotation(previous.q,true);
    }
    for(const {chip,mesh} of settled){
      const p=chip.center.clone().applyQuaternion(mesh.quaternion).add(mesh.position);
      world.createCollider(physical(hull(mesh.geometry,chip.center,.99))
        .setTranslation(...p.toArray()).setRotation(mesh.quaternion));
    }
    const pulp=properties(inner,.84);
    const core=world.createCollider(physical(measured(hull(inner,zero,.994),pulp)),fruit);
    const supports=new Map(),limit=new Uint8Array(256).fill(166);
    const openSectors=new Set();
    function breakFoot(part){
      const rebuild=new Set();
      if(!supports.size){
        world.removeCollider(foot,true);
        for(let k=0;k<32;k++)rebuild.add(k);
      }
      if(part.sector!=null)for(let i=0;i<4;i++){
        openSectors.add(4*part.sector+i);
        rebuild.add(4*part.sector+i);
      }
      for(const {col,to} of part.foot??[]){
        limit[col]=Math.min(limit[col],to);
        rebuild.add(col>>3);
      }
      // Refit only touched arcs to actual lower profile samples. The
      // undamaged flat centre still carries the fruit's weight.
      const pos=part.outer.attributes.position;
      for(const k of rebuild){
        if(supports.has(k))world.removeCollider(supports.get(k),true);
        if(openSectors.has(k)){supports.delete(k);continue;}
        const pts=[-.037,floor,.009,-.037,floor+.042,.009];
        for(let j=8*k;j<8*k+8;j++){
          const r=limit[j];
          for(const v of [j,j+1])for(const row of [154,r,333-r,Math.max(177,333-r),181]){
            const i=row*257+v;
            pts.push(pos.getX(i),pos.getY(i),pos.getZ(i));
          }
        }
        const shape=R.ColliderDesc.convexHull(new Float32Array(pts)).setMass(0)
          .setFriction(.65).setRestitution(0).setRestitutionCombineRule(R.CoefficientCombineRule.Min);
        supports.set(k,world.createCollider(shape,fruit));
      }
    }
    let frame=0,serial=0,film=initial,firstLanding=null,minClearance=Infinity;
    let lastPush=-Infinity,gScale=1,started=false,pressed=false;
    // "floor" is also the local y of the original, flat sugar foot.
    // Only the separate world plane can move or be switched off.
    let planeY=floor,stage,pull=1;
    const airMotion=new V(),airSlip=new V();
    let aloft=false,returnAt=null;
    function start(angle,initialPose){
      if(started||serial)return;
      if(film)cladding=sensor(film);
      fruit.setRotation(initialPose?.q??yaw(angle),true);
      if(initialPose)fruit.setTranslation(initialPose.p,true);
      fruit.recomputeMassPropertiesFromColliders();
      mass=fruit.mass();before=copy(fruit.worldCom());
      root[0]=snapshot(fruit);
      started=true;
    }
    function depth(){
      const {p,q}=snapshot(fruit);
      const up=new V(0,1,0).applyQuaternion(q.invert());
      const v=(outer??inner).attributes.position;
      const wood=stick.depthInfo();
      let edge=Infinity;
      for(let i=0;i<v.count;i++)edge=Math.min(edge,up.x*v.getX(i)+up.y*v.getY(i)+up.z*v.getZ(i));
      let low=Math.min(wood.low,p.y+edge),speed=Math.max(wood.speed,-fruit.linvel().y);
      const anchor={y:p.y,low,speed};
      for(const c of active){
        const r=c.track.at(-1);
        if(!r)continue;
        low=Math.min(low,r.p.y+support(c,r.q));
        speed=Math.max(speed,-c.body.linvel().y);
      }
      return {low,speed,anchor};
    }
    function changeGravity(g,next){
      if(g===gScale)return;
      stage=next;
      if(!g){
        if(stage?.interrupted){
          const lift=body=>{
            const v=body.linvel(),{x,y,z}=v;
            liftVelocity(v,stage.interrupted,body===fruit&&returnAt!=null);
            if(v.x!==x||v.y!==y||v.z!==z)body.setLinvel(v,true);
          };
          if(lastCarry<stage.landingTick)lift(fruit);
          if(stick.body)lift(stick.body);
          for(const c of active)if(c.frame<=stage.landingTick)lift(c.body);
        }
        // Switching during a drop releases the room into the same fall.
        // Keep the air velocity in sync with the resulting drift.
        if(stage?.tick){
          const v=copy(fruit.linvel());
          const gain=MathUtils.smoothstep(v.length(),1.1,2.1);
          stage.fall=gain?v.multiplyScalar(gain):null;
        }
        table.setEnabled(false);
        if(stage?.seat){
          const p=fruit.translation();
          p.y+=stage.seat;
          fruit.setTranslation(p,false);
        }
        planeY=-Infinity;
        aloft=true;returnAt=uncoatedAt=null;
        // Release the whole pile without a separation impulse. Sleeping
        // glass can still be struck and picked like any other shard.
        for(const c of active){
          c.orbit=c.lastOrbit=null;
          c.outside=false;c.exitAxis=null;
          if(c.track.length&&(c.rest||c.touching||c.body.isSleeping())){
            const {p,q}=c.track.at(-1);
            c.body.setTranslation(p,false);
            c.body.setRotation(q,false);
          }
          c.rest=c.bearer=c.watch=c.quiet=c.crown=null;
          c.seat=c.print=null;
          c.supportTick=c.piled=c.landing=c.disturbed=undefined;
          c.supports=0;c.touching=c.atFloor=c.braking=false;
          c.body.enableCcd(true);
          if(c.surface)for(const col of c.colliders){
            col.setFriction(.55);
            col.setRestitution(c.part.kind==='dust'?.08:c.part.kind==='grit'?.23:.39);
          }
        }
      }else if(!gScale){
        planeY=stage?supportAt(stage,frame):floor;
        table.setTranslation({x:0,y:unbounded?planeY:planeY-.5,z:0});
        table.setEnabled(true);
      }
      gScale=g;barrier.enable(g===0);
      stick.body?.wakeUp();
      pull=NaN;
      // A change of field does not impart velocity. Wake unsupported
      // sleepers on return, without disturbing already stable piles.
      if(g>0){
        fruit.wakeUp();
        for(const c of active)if(!c.rest&&!c.touching)c.body.wakeUp();
      }
      fruit.setLinearDamping(g===0?.018:0);
      fruit.setAngularDamping(g===0?.031:.38);
      for(const c of active)if(c.air!=null&&!c.rest&&!c.touching)drag(c);
    }
    function drag(c,body=c.body){
      c.orbitDamping=null;
      const w=1-Math.sqrt(gScale);
      if(w)c.profile??=flightProfile(c.part,c.m);
      body.setLinearDamping(w?MathUtils.lerp(c.air,c.profile.air,w):c.air);
      body.setAngularDamping(w?MathUtils.lerp(c.drag,c.profile.spinAir,w):c.drag);
    }
    // The time axis is always 360 Hz. The crowded peeling phase uses
    // 120 Hz contact integration with CCD. Align inputs to solver
    // boundaries, independent of how often the display requests a pose.
    let coarseFrom=Infinity,stride=1;
    let returning=0;
    const align=t=>t<=coarseFrom?t:3*Math.ceil(t/3);
    let mass=0,before,sugar=0,cladding,hinged=0,stripScale;
    const root=[snapshot(fruit)],contacts={fruit:0,shards:0,table:0},landed=new Set();
    let fineMass=0;
    const active=[],waiting=[],byHandle=new Map(),crossings=[],ground=[];
    const lipShapes=new Map(),lipContacts=[];
    const barrier=secondarySurface(world,fruit,table,inner,outer,chips,byHandle);
    const stick=skewer(world,fruit,table,core,barrier,bodies,stickX,(outer??inner).attributes.position.getY(0)+.028,hz);
    const impacts=tableImpacts(world,fruit,stick,table,root,hz);
    const interaction=feedback(world,table,stick,lipShapes,active,byHandle,fruit,root,hz,barrier);
    let lips=[],lipEpoch=0;
    function fitLips(){
      // Mass is already in the attached sugar. These contact surfaces
      // follow its visible spring and stop moving once the lip settles.
      for(const lip of lips){
        const {part}=lip,value=liftValue(part,(frame-lipEpoch)/hz);
        if(lip.value===value)continue;
        lip.value=value;
        const {axis,pivot,angle}=part.joint;
        const q=new Q().setFromAxisAngle(axis,angle*value);
        const x=part.center.clone().sub(pivot).applyQuaternion(q).add(pivot);
        if(!lip.collider){
          const shape=physical(R.ColliderDesc.convexHull(part.points)??R.ColliderDesc.ball(.012)).setMass(0);
          lip.collider=world.createCollider(shape.setTranslation(...x.toArray()).setRotation(q),fruit);
          lipShapes.set(lip.collider.handle,lip);
        }else{
          lip.collider.setTranslationWrtParent(x);
          lip.collider.setRotationWrtParent(q);
        }
      }
    }
    const recent=new Map(),pairs=new Map(),encounters=new Map();
    // A material id identifies a cut, not a rigid body. The stable index
    // also covers independent strips and repeat releases on rewind.
    const pairKey=(a,b)=>Math.max(a.slot,b.slot)*65536+Math.min(a.slot,b.slot);
    const deflections=orbitalContacts(hz,pairKey);
    function sensor(m){
      return world.createCollider(measured(R.ColliderDesc.ball(.001).setSensor(true)
        .setCollisionGroups(0),m),fruit);
    }
    function add(parts,hit,force,seed,heldLips=lipSnapshot(parts)){
      pressed=hit.press&&hit.g===1;
      if(parts.some(part=>part.strip)&&serial>=3&&coarseFrom===Infinity){
        coarseFrom=frame;
        world.numSolverIterations=4;
      }
      const rnd=mulberry32(seed+741),powder=mulberry32(seed+4907);
      const batch={id:++serial,epoch:frame,hit,force,rnd,powder,chips:[]};
      if(!gScale&&orbitStart!=null)batch.flow=readFlow(active,fruit,hit,frame,hz);
      for(const {collider} of lipShapes.values())world.removeCollider(collider,true);
      lipShapes.clear();lipEpoch=frame;
      lips=heldLips.map(part=>({part}));
      if(cladding){world.removeCollider(cladding,true);cladding=null;}
      hinged=parts.filter(p=>p.attached).length;
      sugar=film?.mass??0;
      for(const part of parts){
        const free=part.id>=0&&!part.residue&&!part.attached;
        if(film&&!free)continue;
        let m;
        if(film&&part.strip&&part.measured){
          // Distribute the tiny tessellation difference over the full
          // remaining shell. Even a lone grain can be the last piece.
          stripScale??=film.mass/part.planMass;
          const measured=part.measured;
          m={mass:measured.mass*stripScale,center:measured.center.clone(),
            inertia:measured.inertia.clone().multiplyScalar(stripScale)};
        }else m=properties(part.geometry,1.49);
        if(film&&part.lastSugar){
          if(film.mass<=0)throw Error('Invalid final sugar mass');
          m.inertia.multiplyScalar(film.mass/m.mass);
          m.mass=film.mass;film=null;
        }else if(film)film=subtract(film,m);
        else sugar+=m.mass;
        const proxy=sensor(m);
        if(!free)continue;
        // Once the table is busy, tiny particles travel analytically.
        // Keep their original geometry, inertia at release and mass.
        const light=(serial>3||part.fleck)&&!part.foot&&!part.base&&
          (part.kind==='dust'||part.kind==='grit'||part.radius<.082||
            serial>5&&part.radius<.112&&part.area<.015||
            part.strip&&!part.crown&&part.area<.063&&part.radius<.217);
        // Even a narrow sliver can be several millimetres long. On the
        // table give it its own contact hull. Keep the ballistic model for
        // loose powder, spall dust and the automatic finishing pass.
        const sliver=light&&hit.g===1&&hit.press&&!hit.strip&&!part.strip&&
          !part.fleck&&part.kind!=='dust'&&part.kind!=='grit'&&
          part.radius*76>=3.4&&m.mass>=.002;
        const fine=light&&!sliver;
        const sections=part.meridian?curvedHulls(part,m.center).map(pts=>R.ColliderDesc.convexHull(pts)).filter(Boolean):[];
        const contact=desc=>physical(desc)
          .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS|R.ActiveEvents.CONTACT_FORCE_EVENTS)
          .setContactForceEventThreshold(0);
        const shape=fine?null:contact(measured(sections.shift()??
          (part.strip||serial>5?supportHull(part,m.center):hull(part.geometry,m.center,.994)),m,zero));
        const surface=part.kind?sheetContact(part):null;
        const glass=hit.g===1&&hit.press&&!part.strip&&part.kind!=='grit'&&part.kind!=='dust';
        // A glancing glass edge should keep sliding and turn the free
        // sheet instead of sticking to it. Switch to stone near the plane.
        const bounce=glass?.48:.39,friction=glass?.34:.55;
        if(surface&&shape)shape.setRestitution(part.kind==='dust'?.08:part.kind==='grit'?.23:bounce).setFriction(friction);
        for(const section of sections)contact(section).setMass(0).setRestitution(bounce).setFriction(friction);
        const chip={part,m,fine,sliver,slot:chips.length,shape,sections,proxy,surface,frame:frame+Math.round(part.start*hz),track:[],
          id:part.id,center:m.center,batch};
        chips.push(chip);batch.chips.push(chip);waiting.push(chip);
      }
      if(film)cladding=sensor(film);
      // A new press must not erase the linear or angular momentum imparted
      // by the old one. Only the new contact is an external impulse.
      fruit.recomputeMassPropertiesFromColliders();
      if(serial===1){
        if(!started){
          if(hit.initialYaw)fruit.setRotation(yaw(hit.initialYaw),true);
          fruit.setLinvel(hit.v,true);fruit.setAngvel(hit.w,true);
          root[0]=snapshot(fruit);
        }
        before=copy(fruit.worldCom());mass=fruit.mass()+(stick.body?.mass()??0);
      }
      // The push is partly absorbed by the still attached sugar. A firm
      // blow transfers the original impulse; a grazing press rocks less.
      const push=hit.press?(batch.chips.some(c=>c.part.kind==='plate')?
        (batch.chips.some(c=>c.part.peel)?.51:.92):batch.chips.length?.45:.23):1;
      const direction=copy(hit.dir);
      const floating=1-Math.sqrt(hit.g??1);
      if(floating&&hit.towardEye){
        // A tap at the centre travels through the COM. A tap near the
        // shoulder has a lever, and a real flick adds tangential impulse.
        const press=copy(hit.towardEye).addScaledVector(hit.shear,-.49*(hit.flick??0)).normalize();
        direction.lerp(press,floating).normalize();
      }
      const strikes=direction.multiplyScalar(-fruit.mass()*(.32+1.85*force)*push);
      if(floating){
        strikes.multiplyScalar(1-floating*(.903-.012*(hit.flick??0)));
        strikes.multiplyScalar(1-.26*floating*lightTouch(hit));
      }
      const orientation=quat(fruit.rotation());
      if(!hit.fromTurn&&!hit.strip){
        lastPush=frame;
        stick.strike(copy(strikes).multiplyScalar(1/fruit.mass()));
        fruit.applyImpulseAtPoint(strikes.applyQuaternion(orientation),
          copy(hit.p).applyQuaternion(orientation).add(fruit.translation()),true);
      }
      waiting.sort((a,b)=>a.frame-b.frame||a.batch.id-b.batch.id);
      return batch;
    }
    function release(chip,p,q){
        const {part,m,batch:{rnd,powder,hit,force}}=chip;
        if(part.foot||part.sector!=null)breakFoot(part);
        // Handoff in the final raised pose, without reseating the plate.
        const center=m.center.clone(),rotation=q.clone();
        if(part.joint){
          const {axis,pivot,angle}=part.joint;
          const turn=new Q().setFromAxisAngle(axis,angle*part.to);
          center.sub(pivot).applyQuaternion(turn).add(pivot);
          rotation.multiply(turn);
        }
        center.applyQuaternion(q).add(p);
        const velocity=copy(fruit.velocityAtPoint(center)),old=copy(fruit.worldCom());
        if(hit.g<1)chip.profile=flightProfile(part,m);
        const spin=copy(fruit.angvel()),linear=copy(fruit.linvel());
        world.removeCollider(chip.proxy,true);
        fruit.recomputeMassPropertiesFromColliders();
        fruit.setLinvel(linear.add(copy(spin).cross(copy(fruit.worldCom()).sub(old))),true);
        let sliverSpin;
        if(chip.fine||chip.sliver){
          const n=part.normal.clone().applyQuaternion(rotation);
          const random=part.kind==='dust'?powder:rnd;
          const {impulse,spin:turnRate}=launch(part,hit,force,m,n,q,random);
          const rate=turnRate*freeImpulse(chip,hit,impulse,rotation,n);
          const axis=new V(random()-.5,random()-.5,random()-.5).normalize();
          fruit.applyImpulseAtPoint(copy(impulse).negate(),center,true);
          fruit.applyTorqueImpulse(copy(axis).multiplyScalar(-rate).multiply(m.inertia).applyQuaternion(rotation),true);
          chip.departure=velocity.addScaledVector(impulse,1/m.mass);
          if(chip.fine){
            fineMass+=m.mass;
            chip.track.push({p:center,q:rotation});
            chip.motion={part,m,birth:frame/hz,spin:rate,axis,kick:new V(),
              drag:part.kind==='dust'?10.7:part.kind==='grit'?5.1:2};
            return;
          }
          // Same launch, recoil and random stream as the original grain.
          // Only subsequent contacts can redirect it.
          velocity.addScaledVector(n,Math.max(0,1.5-velocity.dot(n)));
          sliverSpin=axis.multiplyScalar(rate);
        }
        const body=world.createRigidBody(desc().setTranslation(...center.toArray()).setRotation(rotation));
        const collider=world.createCollider(chip.shape,body);
        chip.handle=collider.handle;chip.collider=collider;byHandle.set(chip.handle,chip);
        chip.colliders=[collider];
        for(const section of chip.sections){
          const piece=world.createCollider(section,body);
          chip.colliders.push(piece);byHandle.set(piece.handle,chip);
        }
        body.recomputeMassPropertiesFromColliders();
        chip.body=body;bodies.push(body);active.push(chip);barrier.release(chip);
        if(sliverSpin){
          chip.air=2;chip.drag=7;chip.braking=false;
          body.setLinvel(velocity,true);body.setAngvel(sliverSpin,true);
          drag(chip);
          return;
        }
        body.setLinvel(velocity,true);body.setAngvel(spin,true);
        const n=part.normal.clone().applyQuaternion(rotation);
        let impulse,rate;
        const tiny=part.kind==='dust',random=tiny?powder:rnd;
        if(part.kind){
          const r=launch(part,hit,force,m,n,q,random);
          impulse=r.impulse;rate=r.spin;
          chip.air=tiny?10.7:part.kind==='grit'?5.1:part.crumb?1.98:1.2;
          chip.drag=tiny?7.1:part.crumb?2.15:.88;
          chip.braking=false;
          drag(chip,body);
        }else{
          chip.air=0;chip.drag=.38;
          if(gScale<1)drag(chip,body);
          const side=m.center.clone().sub(hit.p).applyQuaternion(q).projectOnPlane(n).normalize();
          const kick=(1.85+3.15*rnd())*force**.62*MathUtils.clamp((.11/m.mass)**.32,.45,2.65);
          impulse=n.clone().addScaledVector(side,.45+.81*rnd())
            .addScaledVector(copy(hit.shear).applyQuaternion(q),.48).multiplyScalar(m.mass*kick);
          rate=Math.min(32,kick/(.05+part.radius));
        }
        // Paired impulses at the same point conserve total angular momentum.
        rate*=freeImpulse(chip,hit,impulse,rotation,n);
        body.applyImpulse(impulse,true);fruit.applyImpulseAtPoint(copy(impulse).negate(),center,true);
        if(part.spall)chip.departure=copy(body.linvel());
        const tumble=new V(random()-.5,random()-.5,random()-.5).normalize();
        if(hit.press&&part.joint&&(part.kind==='plate'||part.kind==='wing')){
          // Continue the rotation about the last bonded edge rather than
          // suddenly switching to an unrelated axis at separation. Leave
          // more torsion in the narrow corner than in the central plate.
          const main=part.kind==='plate';
          const seam=part.joint.axis.clone();
          if(hit.g<1&&part.joint.angle<0)seam.negate();
          tumble.lerp(seam,main?.74:.56).normalize();
          rate*=main&&!part.peel?1.78:1.36;
        }
        tumble.multiplyScalar(part.kind?rate:(.51+.82*rnd())*rate);
        const torque=tumble.multiply(m.inertia).applyQuaternion(rotation);
        body.applyTorqueImpulse(torque,true);fruit.applyTorqueImpulse(torque.negate(),true);
    }
    function record(resting){
      let pose=snapshot(fruit);
      if(gScale>0&&uncoatedAt!=null&&!aloft&&!driven&&frame-uncoatedAt>.38*hz&&!fruit.isSleeping()){
        const {p,q}=pose;
        const n=Math.round(.12*hz);
        let canSleep=true,keepPose=resting;
        for(let i=1;i<=n&&canSleep;i+=3){
          const a=root.at(-i);
          const distance2=a.p.distanceToSquared(p),angle=a.q.angleTo(q);
          canSleep=distance2<(.94/38)**2&&angle<.024;
          keepPose=keepPose&&distance2<(.20/38)**2&&angle<.006;
        }
        if(canSleep&&copy(fruit.linvel()).length()*38<23){
          fruit.sleep();
          // Keep the last supported pose only on tiny solver corrections
          // while a different fragment or the detached handle is moving.
          const prev=root.at(-1);
          if(keepPose&&p.distanceToSquared(prev.p)<(.065/38)**2&&q.angleTo(prev.q)<.002){
            pose=prev;
            fruit.setTranslation(pose.p,false);
            fruit.setRotation(pose.q,false);
          }
        }
      }
      if(!unbounded){
        cover(pose.p);
        if(stick.body)cover(stick.body.translation());
      }
      root.push(pose);
      while(waiting.length&&waiting[0].frame<=frame)release(waiting.shift(),pose.p,pose.q);
      returning=0;
      for(const chip of active){
        const base=chip.rest?.base;
        if(base&&!pairs.has(pairKey(chip,base))){
          const seat=chip.rest.seat,last=base.track.at(-1);
          if(seat.p.distanceToSquared(last.p)>(.09/38)**2||seat.q.angleTo(last.q)>.035)disturb(chip,frame);
        }
        let asleep=chip.body.isSleeping();
        if(chip.rest&&!asleep){
          chip.body.setTranslation(chip.rest.p,false);
          chip.body.setRotation(chip.rest.q,false);
          chip.body.sleep();asleep=true;
        }
        if(asleep&&chip.track.length){
          chip.track.push(chip.track.at(-1));continue;
        }
        const r=snapshot(chip.body);
        if(!unbounded)cover(r.p);
        const bottom=r.p.y-planeY<chip.part.radius*2+.12?support(chip,r.q):0;
        const clearance=r.p.y+bottom-planeY;
        // Only shards already aloft when the table returned count. Leave
        // ordinary 1 G strikes and sleepers out of this decision.
        if(stage?.solid&&chip.frame<=stage.tick)returning++;
        if(r.p.y-planeY<chip.part.radius*2+.12){
          const gap=clearance;
          if(gap<0){
            r.p.y-=gap;
            // Keep small resting solver tolerances out of the visual mesh.
            // Feeding those tiny corrections back would launch slivers again.
            if(gap<-.004){
              const v=copy(chip.body.linvel());
              chip.body.setTranslation(r.p,false);
              if(v.y<0){
                const drag=Math.max(0,1+.38*v.y/Math.max(.01,Math.hypot(v.x,v.z)));
                v.set(v.x*drag,v.y<-3?-v.y*.19:0,v.z*drag);
                chip.body.setLinvel(v,false);
                chip.body.setAngvel(copy(chip.body.angvel()).multiplyScalar(.87),false);
              }
            }
          }
        }
        // Switch to edge-on-stone friction on approach. The glass-glass
        // response of the first flight remains independent of the table.
        if(chip.surface&&!chip.atFloor&&clearance<.22){
          chip.atFloor=true;
          for(const c of chip.colliders){
            c.setRestitution(chip.surface.bounce);
            c.setFriction(chip.surface.friction);
          }
        }
        r.near=clearance<.14/38;
        // CCD remains on in flight. Once an edge has come to rest it
        // costs another sweep against every other resting body. Rapier
        // still sees the collider and wakes it on impact.
        if(coarseFrom<=frame&&chip.landing!=null&&frame-chip.landing>hz*.12){
          const v=chip.body.linvel(),speed2=v.x*v.x+v.y*v.y+v.z*v.z;
          if(speed2<.35&&chip.body.isCcdEnabled())chip.body.enableCcd(false);
          else if(speed2>2&&!chip.body.isCcdEnabled())chip.body.enableCcd(true);
        }
        if(chip.crown!=null){
          // Do not pin a loose chip to a moving rigid body. It must still
          // slide down the shoulder or be dislodged by the next tap.
          if(gScale!==1||frame-chip.crown>3||chip.landing!=null){
            chip.crown=null;drag(chip);chip.braking=false;
          }else{
            const v=copy(chip.body.linvel()).sub(fruit.velocityAtPoint(r.p));
            if(v.lengthSq()<.16){
              chip.body.setAngularDamping(80);chip.body.setLinearDamping(24);
              // Rolling resistance in the stem hollow. Cancel only a
              // sub-millimetre rattle relative to the moving fruit.
              if(v.lengthSq()<.065**2&&copy(chip.body.angvel()).lengthSq()<5**2){
                chip.body.setLinvel(fruit.velocityAtPoint(r.p),false);
                chip.body.setAngvel(fruit.angvel(),false);
              }
            }else drag(chip);
          }
        }
        if(gScale>0&&chip.surface&&(chip.landing!=null||chip.piled!=null))settle(chip,r,clearance,frame,hz,frame>=coarseFrom);
        minClearance=Math.min(minClearance,r.p.y+bottom-planeY);
        chip.track.push(r);
      }
    }
    // Split tabletop events from the existing first-flight measurements.
    // An impulse is in gram * scene unit / second before conversion.
    function measureContact(e){
      stick.contact(e,frame+stride,stride/hz);
      if(!gScale)interaction.contact(e,frame,stride);
      const a=byHandle.get(e.collider1()),b=byHandle.get(e.collider2());
      if(!a||!b){
        const chip=a??b,lip=lipShapes.get(a?e.collider2():e.collider1());
        // A loose rim can fall back into the hollow around the skewer.
        // Count actual fruit support, never an arbitrary height crossing.
        if(chip?.sliver&&gScale===1&&chip.landing==null&&frame-chip.frame>hz*.10&&
           (lip||e.collider1()===core.handle||e.collider2()===core.handle)&&
           chip.track.at(-1).p.y-root.at(-1).p.y>.52){
          chip.crown=frame+stride;
        }
        if(chip?.rest&&(driven||frame-lastPush<hz*.1||e.collider1()===stick.handle||e.collider2()===stick.handle)&&
           e.collider1()!==table.handle&&e.collider2()!==table.handle&&
           e.totalForceMagnitude()*stride/hz*38>chip.m.mass*14)disturb(chip,frame+stride);
        if(!chip||!lip||chip.landing!=null)return;
        // A contact event alone may be grazing the CCD tolerance. Only
        // record impulses large enough to change flight by at least 2 cm/s.
        const impulse=e.totalForceMagnitude()*stride/hz*.038;
        if(impulse<chip.m.mass*.02)return;
        const last=chip.lipImpact;
        if(last?.lip===lip.part.id&&frame+stride-last.tick<8){
          last.impulse+=impulse;return;
        }
        chip.lipImpact={tick:frame+stride,hit:chip.batch.id,id:chip.id,kind:chip.part.kind,
          age:frame+stride-chip.frame,lip:lip.part.id,rise:lip.value,impulse,mass:chip.m.mass};
        lipContacts.push(chip.lipImpact);
        return;
      }
      const grounded=a.landing!=null||b.landing!=null||a.piled!=null||b.piled!=null;
      if(!gScale&&orbitStart!=null)deflections.contact(a,b,e.totalForceMagnitude()*stride/hz,frame+stride);
      if(!grounded&&a.batch===b.batch)return;
      const impulse=e.totalForceMagnitude()*stride/hz;
      if(!(impulse>1e-8))return;
      if(grounded){
        transfer(a,b,impulse,frame,hz,stride);transfer(b,a,impulse,frame,hz,stride);
        // Ignore resting support forces and merge adjacent solver events.
        if(impulse*38<Math.min(a.m.mass,b.m.mass)*12)return;
        const key=pairKey(a,b);
        const last=recent.get(key);
        recent.set(key,frame);
        if(frame-last<8)return;
      }
      let point,normal;
      // On a curved shard the touching section can be a secondary hull.
      world.contactPair(world.getCollider(e.collider1()),world.getCollider(e.collider2()),manifold=>{
        if(!point&&manifold.numSolverContacts()){
          point=manifold.solverContactPoint(0);normal=manifold.normal();
        }
      });
      const pair=a.batch.id<b.batch.id?[a,b]:[b,a];
      const state=chip=>{
        const r=chip.track.at(-1),prev=chip.track.at(-2);
        return {hit:chip.batch.id,id:chip.id,kind:chip.part.kind,mm:76*chip.part.radius,
          massMG:1000*chip.m.mass,age:frame-chip.frame,
          before:prev?r.p.clone().sub(prev.p).multiplyScalar(hz*.038).toArray():null,
          after:copy(chip.body.linvel()).multiplyScalar(.038).toArray()};
      };
      const height=gScale?Math.min(...pair.map(c=>c.body.translation().y+support(c,quat(c.body.rotation()))-planeY))*38:null;
      if(grounded){
        if(!point||height>.5)return;
        ground.push({tick:frame+stride,impulse:impulse*.038,height,
          point:copy(point).toArray(),normal:copy(normal).toArray(),
          pair:pair.map(c=>({...state(c),resting:priorRest(c,hz),landing:c.landing??null}))});
      }else if(!gScale||height>=.05){
        const tick=frame+stride,key=pairKey(a,b),prior=encounters.get(key);
        // Two edges can contact again within a single display frame.
        // Preserve the incident velocity and the exit after the last
        // impulse. Never add a second kick to a Rapier contact.
        const event={tick,impulse:impulse*.038,height,
          point:point?copy(point).toArray():null,normal:normal?copy(normal).toArray():null,
          pair:pair.map(state)};
        if(gScale===1){
          // Keep the old sample immutable: seeking to the earlier tick
          // must not expose the velocity from a later edge contact.
          if(prior&&tick-(prior.begin??prior.tick)<=hz/60&&prior.pair.every(p=>p.before)){
            event.begin=prior.begin??prior.tick;
            event.impulse+=prior.impulse;
            for(let i=0;i<2;i++)event.pair[i].before=prior.pair[i].before;
          }
          encounters.set(key,event);
        }
        crossings.push(event);
      }
    }
    let driven=false,uncoatedAt=null;
    function quietTable(){
      // Use the same last 100 ms of solved motion at every presentation
      // rate. An exposed edge touching the floor is not enough. Never
      // skip a release, a gravity transition, rolling, or the next tap.
      if(!film||gScale!==1||pull!==1||aloft||waiting.length||!serial||
         frame-lastPush<.28*hz||!stick.canRest||active.length<12)return false;
      const r=root.at(-1),a=root.at(-37);
      if(!a||a.p.distanceToSquared(r.p)>(.012/38)**2||Math.abs(r.q.dot(a.q))<1-2e-7)return false;
      if(copy(fruit.linvel()).lengthSq()>.022**2||copy(fruit.angvel()).lengthSq()>.025**2)return false;
      for(const c of active){
        if(c.seat)return false;
        if(c.rest||c.body.isSleeping())continue;
        if(c.crown==null||frame-c.crown>3){
          // A tapered tip can reach the table just below the hull.
          // Require every sampled pose over the same 120 ms as a
          // re-impact, not merely a small instantaneous velocity.
          if(c.track.at(-1)===c.track.at(-2)&&priorRest(c,hz))continue;
          return false;
        }
        const end=c.track.at(-1),start=c.track.at(-37);
        if(!start||start.p.distanceToSquared(end.p)>(.04/38)**2||Math.abs(start.q.dot(end.q))<.99995)return false;
      }
      return true;
    }
    function bridge(track,landed=false){
      if(stride===1||track.length<2)return;
      const b=track.pop(),a=track.at(-1);
      // A static contact should not keep shimmering. Measure travel
      // against the last displayed pose so real drift still accumulates.
      if(landed&&b.near===a.near&&b.p.distanceToSquared(a.p)<(.028/38)**2&&
         Math.abs(a.q.dot(b.q))>1-1.1e-6){for(let i=0;i<stride;i++)track.push(a);return;}
      if(a===b){for(let i=0;i<stride;i++)track.push(b);return;}
      for(let i=1;i<stride;i++){
        const t=i/stride;
        const p=new V().lerpVectors(a.p,b.p,t);
        if(track===root&&stage?.seat&&stage.tick===frame-stride)p.y+=stage.seat*(1-t);
        track.push({p,q:new Q().slerpQuaternions(a.q,b.q,t),
          near:a.near&&b.near});
      }
      track.push(b);
    }
    let orbitStart=null,lastCarry=-Infinity;
    function step(turn,input){
      if(input?.g!=null)changeGravity(input.g,input.stage);
      if(input?.orbit!=null){
        lastCarry=-Infinity;
        orbitStart=input.orbit&&gScale===0?frame:null;
        if(orbitStart==null)for(const c of active){
          if(!gScale)coastOrbit(c,frame/hz);
          else c.orbit=c.lastOrbit=null;
        }
      }
      if(stage?.catchY!=null&&planeY<stage.level){
        planeY=supportAt(stage,frame+stride);
        catchShards(active,planeY,support);
        table.setTranslation({x:0,y:unbounded?planeY:planeY-.5,z:0});
      }
      const nextPull=gScale*pullAt(stage,frame);
      if(nextPull!==pull){
        world.gravity={x:0,y:-gravity*nextPull,z:0};
        if(pull===0&&nextPull>0){
          fruit.wakeUp();
          stick.body?.wakeUp();
          for(const c of active)c.body.wakeUp();
        }
        pull=nextPull;
      }
      if(!gScale||stick.body)barrier.refresh();
      if(input?.finger&&gScale===0)interaction.apply(input.finger,frame,stride/hz);
      // A throw back through the belt acts on the fingered plate only.
      // Keep the same decision on the timed stroke for the free flakes.
      if(input?.finger?.flick&&orbitStart!=null&&input.sweeps){
        const k=input.finger;
        const leader=active.find(c=>c.id===k.id&&c.batch.id===k.hit);
        // A circular gesture can begin on a plate. Only an actual
        // release starts the post-throw contact window.
        const released=interaction.strokes.at(-1)?.tick===frame&&leader?.orbit;
        if(released)released.fired=frame/hz;
        for(const s of input.sweeps)if(s.id===k.id&&s.hit===k.hit)
          s.counter=(released?.counter??0)>.14;
      }
      const holding=input?.carry||input?.throw;
      // A throw made during the descent belongs to the hand, not the impact.
      if(holding&&gScale>0)lastCarry=frame;
      const resting=uncoatedAt!=null&&!aloft&&turn==null&&!driven&&!holding&&!input?.wood&&
        !waiting.length&&fruit.isSleeping();
      stick.grip(input?.carry);
      stick.beforeStep(input,stride/hz,frame,gScale,gravity*pull,resting);
      if(holding){
        const v=input.throw??copy(input.carry).sub(fruit.translation()).multiplyScalar(47).clampLength(0,18);
        // Follow the pointer through velocities, so CCD, the table and
        // airborne fragments still see a moving rigid body.
        fruit.setLinvel(v,true);
        if(input.throw){
          // Hand-off at the actual point on the stick. Only velocity
          // transverse to its lever imparts a couple. The arm changes as
          // the remaining coating moves the COM. The hand absorbs part
          // of the torque; the free flight itself is never prescribed.
          const grip=input.grip??new V(stickX,1.49,0);
          const q=quat(fruit.rotation());
          const lever=copy(grip).sub(fruit.localCom()).applyQuaternion(q);
          const moment=lever.cross(v).multiplyScalar(.145*fruit.mass());
          const principal=q.multiply(quat(fruit.principalInertiaLocalFrame()));
          moment.applyQuaternion(principal.clone().invert()).divide(fruit.principalInertia()).applyQuaternion(principal);
          const w=copy(fruit.angvel()).multiplyScalar(.35).add(moment);
          fruit.setAngvel(w.clampLength(0,1.4),true);
        }else fruit.setAngvel(copy(fruit.angvel()).multiplyScalar(Math.exp(-18*stride/hz)),true);
      }
      // An idle pile and fruit can share a contact island. Do not ask
      // Rapier to solve the same residual overlaps and wake that island
      // again. Keep the replay clock and every pose index intact.
      // A projecting glass tip can rest on the stone while its smaller
      // convex proxy has no contact. In that case require a repeated pose
      // and the same 120 ms of table support used to verify re-impacts.
      if((resting&&stick.canRest&&
         active.every(c=>c.body.isSleeping()||c.track.at(-1)===c.track.at(-2)&&priorRest(c,hz)))||
         (turn==null&&!driven&&!input&&quietTable())){
        frame+=stride;
        stick.record(frame,stride,planeY);
        for(let j=0;j<stride;j++){
          root.push(root.at(-1));
          for(const c of active){
            c.track.push(c.track.at(-1));
            if(c.crown!=null)c.crown=frame;
          }
        }
        return;
      }
      // A returned fruit can roll on its side, well beyond the old
      // sugar foot. Only apply rolling resistance after real contact.
      if(fruit.translation().y>planeY-floor+.22){
        aloft=true;
        if(returnAt!=null){
          returnAt=null;fruit.setAngularDamping(gScale?.38:.031);
          fruit.setLinearDamping(gScale?0:.018);
        }
      }
      if(gScale>0&&aloft&&!holding){
        world.contactPairsWith(table,c=>{
          if(c.parent()?.handle!==fruit.handle)return;
          // A planted skewer is a pivot. Only start rolling resistance
          // when the body of the apple itself takes the load.
          if(stage?.tip&&c.handle===stick.handle)return;
          world.contactPair(c,table,m=>{
            if(m.numSolverContacts()){returnAt=frame;aloft=false;}
          });
        });
      }
      if(returnAt!=null&&!holding){
        const toppled=stage?.tip&&returnAt-stick.lastSupport<.26*hz;
        const drag=toppled?MathUtils.smoothstep((frame-returnAt)/hz,0,.052):
          MathUtils.smoothstep((frame-returnAt)/hz,.012,.18);
        fruit.setAngularDamping(.38+drag*15);
        fruit.setLinearDamping(drag*7);
      }
      // Once the last flat sugar pad is gone the pulp rocks on a bed of
      // slivers. Dissipate that small rolling motion only after the last
      // release, keeping the initial recoil and hand-driven turn intact.
      if(gScale>0&&!aloft&&!holding&&!film&&stripScale!=null&&!waiting.length){
        uncoatedAt??=frame;
        if(turn!=null)uncoatedAt=frame;
        const resistance=MathUtils.smoothstep((frame-uncoatedAt)/hz,.12,.38);
        fruit.setAngularDamping(.38+resistance*32);
        fruit.setLinearDamping(resistance*9);
      }
      // A hand on the handle prescribes only yaw. Rapier still sees the
      // rotating contact velocity and solves tilt and table collisions.
      let target;
      if(lips.length&&(turn||active.length))fitLips();
      if(turn!=null||driven){
        const w=copy(fruit.angvel());
        w.y=(turn??0)*hz/stride;
        fruit.setAngvel(w,true);
        if(turn!=null)target=heading(fruit.rotation())+turn;
      }
      driven=turn!=null;
      // Rapier can put a nearly weightless slow mover to sleep after
      // 0.5 s. Maintain only unsupported movers, never wake resting piles.
      if(!gScale&&frame%90<stride){
        if(!fruit.isSleeping())fruit.wakeUp();
        for(const c of active)if(!c.body.isSleeping())c.body.wakeUp();
      }
      // Keep the original release and face-dependent resistance before
      // applying the separate, zero-gravity orbital force.
      const fall=!gScale&&fallVelocity(stage,frame,hz,airMotion);
      if(gScale<1){
        const dt=stride/hz*(1-Math.sqrt(gScale));
        for(const c of active){
          if(c.rest||c.touching||c.body.isSleeping())continue;
          if(fall){
            // Face drag and Rapier damping should respond to the velocity
            // relative to the falling air, including on a very thin plate.
            c.body.setLinvel(airSlip.copy(c.body.linvel()).sub(fall),false);
            if(c.profile?.resistance)coast(c,dt);
            const out=airSlip.copy(c.body.linvel()).addScaledVector(fall,(1+dt*c.body.linearDamping())/(1+dt*.018));
            c.body.setLinvel(out,false);
          }else if(c.profile?.resistance)coast(c,dt);
        }
      }
      if(gScale===0&&orbitStart!=null){
        if(holding)lastCarry=frame;
        const wake=frame%(hz/60)===0&&towSample(root,frame,hz,lastCarry);
        if(wake)root[frame].wake=wake;
        if(active.length)orbitStep(active,fruit,frame,orbitStart,hz,input?.sweeps,fall,wake);
      }
      // One CCD pass still sweeps each fast body. Extra passes restart
      // the world at intermediate times of impact. Don't pay that cost for
      // a cascade of simultaneous landings. Keep the 360 Hz clock and
      // the full CCD sweep. Use the existing crowded solver for piles
      // only while playing at the stationary table.
      const pile=pressed&&gScale===1&&active.length>=32&&!holding&&!driven&&!aloft&&!stick.body&&
        !returning&&!input?.wood&&film!=null;
      const iterations=frame>=coarseFrom?4:pile||active.length>=96?5:8;
      if(world.numSolverIterations!==iterations)world.numSolverIterations=iterations;
      const singlePass=frame>=coarseFrom||(pull>0&&returning>=16)||pile;
      const passes=singlePass?1:active.length>=96?2:3;
      if(world.maxCcdSubsteps!==passes)world.maxCcdSubsteps=passes;
      if(!gScale&&orbitStart!=null)deflections.prepare(active,frame);
      world.step(events);
      impacts.observe(frame,stride,gScale,planeY);
      if(driven){
        const q=quat(fruit.rotation());
        fruit.setRotation(q.premultiply(yaw(deltaAngle(target-heading(q)))),true);
      }
      events.drainCollisionEvents((a,b,started)=>{
        if(a===table.handle||b===table.handle){
          if(!gScale)return;
          const other=a===table.handle?b:a;
          const chip=byHandle.get(other);
          if(chip){
            chip.supports=Math.max(0,(chip.supports??0)+(started?1:-1));
            chip.touching=chip.supports>0;
          }
          if(!started)return;
          if(chip&&chip.landing==null){
            chip.landing=frame+stride;
            (chip.landings??=[]).push(chip.landing);
          }
          contacts.table++;landed.add(chip?.handle??other);
          firstLanding??=(frame+stride)/hz;
        }else{
          const c=byHandle.get(a),d=byHandle.get(b);
          if(c&&d){
            const key=pairKey(c,d);
            if(c.colliders.length===1&&d.colliders.length===1){
              if(started){pairs.set(key,[c,d]);contacts.shards++;}
              else pairs.delete(key);
            }else{
              // Several sections can touch the same neighbour. Preserve
              // the pair until its last physical contact has ended.
              const pair=pairs.get(key)??[c,d,new Map()];
              const id=Math.min(a,b)+','+Math.max(a,b);
              if(started){
                const ca=world.getCollider(a),cb=world.getCollider(b);
                pair[2].set(id,pair[0]===c?[ca,cb]:[cb,ca]);
                if(!pairs.has(key)){pairs.set(key,pair);contacts.shards++;}
              }else{
                pair[2].delete(id);
                if(pair[2].size===0)pairs.delete(key);
              }
            }
          }else if(started)contacts.fruit++;
        }
      });
      if(gScale)for(const [a,b,links] of pairs.values())bear(a,b,frame+stride,links,hz);
      events.drainContactForceEvents(measureContact);
      deflections.flush(fruit,frame+stride,expansion(active.length));
      stick.record(frame+stride,stride,planeY);
      frame+=stride;record(resting);
      for(const [a,b,links] of pairs.values()){
        if(a.track.at(-1)===a.track.at(-2)&&b.track.at(-1)===b.track.at(-2))continue;
        if(gScale>0)supportStack(a,b,frame,hz,planeY,support,links);
      }
      if(gScale===1){
        for(const c of active)seatEdge(c,frame,hz,planeY,support,stride);
        seatPile(active,frame,hz,planeY,support,pressed&&frame<coarseFrom);
      }
      if(stride>1){
        bridge(root);
        for(const c of active)if(c.frame<frame)bridge(c.track,c.landing!=null&&frame-c.landing>hz*.12);
      }
    }
    function advance(tick,turns,commands){
      while(frame<tick){
        // Never integrate across the instant a new mass leaves the skin.
        const span=frame<coarseFrom?1:Math.min(3-frame%3,(waiting[0]?.frame??Infinity)-frame);
        const n=Math.max(1,span);
        if(n!==stride){stride=n;world.timestep=n/hz;}
        let turn;
        for(let i=1;i<=stride;i++){
          const delta=turns?.get(frame+i);
          if(delta!=null)turn=(turn??0)+delta;
        }
        step(turn,commands?.get(frame));
      }
      return frame;
    }
    function massError(){return !serial&&!started?0:Math.abs(mass-fineMass-bodies.reduce((s,b)=>s+b.mass(),0));}
    function finish(){
    const report={mass,remaining:fruit.mass(),sugar,comBefore:before.toArray(),comAfter:copy(fruit.localCom()).toArray(),
      flight:chips.filter(c=>c.part.kind).map(c=>({
        id:c.part.id,kind:c.part.kind,frame:c.frame,landing:c.landing??null,
        massMG:c.m.mass*1000,spanMM:76*c.part.radius,
        travelMM:38*Math.max(...c.track.slice(0,(c.landing??hz*duration)-c.frame+1).map(r=>r.p.distanceTo(c.track[0].p)))
      })),
      free:chips.length,hinged,contacts,
      massError:Math.abs(mass-fineMass-bodies.reduce((s,b)=>s+b.mass(),0)),
      landed:landed.size,minClearance:chips.length?minClearance:null,firstLanding,gravitySI:gravity*gScale*.038,
      minCenterHeight:chips.length?Math.min(...chips.map(c=>Math.min(...c.track.map(r=>r.p.y-floor)))):null,
      endMotionMM:Math.max(0,...chips.map(c=>c.track.at(-1).p.distanceTo((c.track.at(-Math.round(hz*.1))??c.track[0]).p)*38)),
      endSpeed:Math.max(...bodies.map(b=>copy(b.linvel()).length()))};
    return {root,report,chips:chips.map(({part,m,frame,track})=>({id:part.id,center:m.center,frame,track}))};
    }
    return {depth,get planeY(){return planeY;},get tableEnabled(){return table.isEnabled();},get pull(){return pull;},
      stick,interaction,add,advance,align,start,root,chips,crossings,ground,contacts,lipContacts,massError,finish,
      deflections:deflections.events,
      appleHits:impacts.hits,
      get gravityFactor(){return gScale;},get coatingMass(){return film?.mass??0;},get frame(){return frame;},get pending(){return waiting.length;},
      free(){events.free();world.free();}};
}

// Existing one-strike offline checks use the same solver and release code.
export function simulate(inner,parts,hit,force,stickX,seed,floor,previous,settled=[]){
  const sim=arena(inner,stickX,floor,null,previous,settled);
  try{
    sim.add(parts,hit,force,seed);
    sim.advance(Math.round(hz*duration));
    return sim.finish();
  }finally{sim.free();}
}
