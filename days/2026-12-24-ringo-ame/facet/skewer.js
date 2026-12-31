// Coordinates are in the table frame, except for a seated handle, whose
// translation, rotation and elastic mode live in the fruit's local frame.
import R from '@dimforge/rapier3d-compat';
import {Vector3 as V,Quaternion as Q,MathUtils} from 'three/webgpu';
import {tipSupport} from './tip-landing.js';
const {clamp,lerp}=MathUtils;
export const half=.786,radius=.04,centreY=1.26;
const up=new V(0,1,0),vec=p=>new V().copy(p),rot=q=>new Q().copy(q);
const events=R.ActiveEvents.COLLISION_EVENTS|R.ActiveEvents.CONTACT_FORCE_EVENTS;
const mass=.48,omega=55,flexTolerance=.003;
function lowest(p,q){
  return p.y-half*Math.abs(1-2*(q.x*q.x+q.z*q.z))-radius;
}
export function skewer(world,fruit,table,core,barrier,bodies,x,socketY,hz){
  const seat=new V(x,socketY,0),depth=socketY-centreY+half+radius+.018;
  const capsule=()=>R.ColliderDesc.capsule(half,radius).setMass(mass)
    .setFriction(.46).setRestitution(.33).setActiveEvents(events).setContactForceEventThreshold(0);
  let collider=world.createCollider(capsule().setTranslation(x,centreY,0),fruit);
  const support=tipSupport(fruit,collider,hz);
  let body=null,wear=0,slip=0,freed=-1,lastFloor=-Infinity,quiet=0;
  const p=new V(x,centreY,0),q=new Q(),flex=new V(),speed=new V(),slack=new V();
  const last=new V(),load=new V(),before=new V(),normal=new V(),tip=new V();
  const timeline=[],impacts=[];
  let held=false,priorGrip=null,lastGrab=null,vy=0,wasOnFloor=false,moved=false;
  const placedP=p.clone(),placedQ=q.clone();
  const sample=()=>({p:body?vec(body.translation()):p.clone(),q:body?rot(body.rotation()):q.clone(),
    flex:flex.clone(),slip,wear,freed});
  timeline.push(sample());
  function at(tick){
    const t=clamp(tick,0,timeline.length-1),i=Math.floor(t),a=timeline[i],b=timeline[i+1];
    if(!b||a===b||i===t||a.freed!==b.freed)return a;
    const u=t-i;
    return {p:a.p.clone().lerp(b.p,u),q:a.q.clone().slerp(b.q,u),flex:a.flex.clone().lerp(b.flex,u),
      wear:lerp(a.wear,b.wear,u),slip:lerp(a.slip,b.slip,u),freed:a.freed};
  }
  function pose(){
    if(body)return {p:vec(body.translation()),q:rot(body.rotation())};
    const a=rot(fruit.rotation());
    return {p:p.clone().applyQuaternion(a).add(fruit.translation()),q:a.multiply(q)};
  }
  function depthInfo(){
    const a=pose(),b=body??fruit;
    const v=up.clone().applyQuaternion(a.q).multiplyScalar(half);
    return {low:lowest(a.p,a.q),speed:Math.max(0,-b.velocityAtPoint(a.p.clone().add(v)).y,
      -b.velocityAtPoint(a.p.clone().sub(v)).y)};
  }
  function detach(frame,g){
    const a=pose(),axis=up.clone().applyQuaternion(a.q);
    const inherited=vec(fruit.velocityAtPoint(a.p)),spin=vec(fruit.angvel());
    const origin=vec(fruit.worldCom());
    world.removeCollider(collider,true);
    fruit.recomputeMassPropertiesFromColliders();
    fruit.setLinvel(vec(fruit.linvel()).add(spin.clone().cross(vec(fruit.worldCom()).sub(origin))),true);
    // Only this rod sees the concave stem well. The old convex release
    // hull runs across the recess and would launch the buried end.
    core.setCollisionGroups(0x0001fff7);
    barrier.forStick();
    body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...a.p.toArray())
      .setRotation(a.q).setCcdEnabled(true).setAdditionalSolverIterations(6));
    collider=world.createCollider(capsule().setCollisionGroups(0x0008ffff)
      .setFriction(.59).setRestitution(.26),body);
    bodies.push(body);freed=frame;
    body.setLinvel(inherited,true);body.setAngvel(spin,true);
    const impulse=axis.multiplyScalar(mass*(g?1.65:.32));
    body.applyImpulse(impulse,true);
    fruit.applyImpulseAtPoint(impulse.negate(),a.p,true);
    lastGrab=null;quiet=0;wasOnFloor=false;
  }
  // Stored inputs are displacements in the original grip plane. Work
  // comes from travel, not held duration or the number of pointer events.
  function pry(hand){
    if(!hand){held=false;last.setScalar(0);load.setScalar(0);return;}
    const d=hand.rock.clone().clampLength(0,.55);
    const side=Math.hypot(d.x-last.x,d.z-last.z);
    const pull=Math.max(0,hand.pull-last.y);
    const old=wear;
    wear=clamp(wear+.68*side+.63*pull,0,1);
    // Irreversible slip increases under tension. Nothing comes out just
    // because an end was struck or because the skewer is held sideways.
    slip=Math.min(depth,slip+pull*(.045+.79*((old+wear)/2)**3));
    last.copy(d);last.y=hand.pull;held=true;
    slack.lerp(d.clone().multiplyScalar(.34*wear),Math.min(1,side*2.5));
    load.copy(d).multiplyScalar(.225);
  }
  function drive(hand,dt,g){
    if(!hand){lastGrab=null;return;}
    const pos=vec(body.translation()),q=rot(body.rotation());
    const arm=up.clone().applyQuaternion(q).multiplyScalar(clamp(hand.h??0,-half,half));
    if(hand.release){
      if(lastGrab){
        const v=hand.release.clone().clampLength(0,g?6.5:2.1);
        body.setLinvel(v,true);
        body.setAngvel(vec(body.angvel()).multiplyScalar(.26)
          .add(arm.cross(v).multiplyScalar(1.65)).clampLength(0,6.4),true);
      }
      lastGrab=null;return;
    }
    // Pull at the picked material point. The body remains dynamic, so a
    // dragged end cannot be teleported through the apple or the floor.
    const point=pos.add(arm);
    if(!lastGrab)lastGrab=hand.goal.clone().sub(point);
    lastGrab.multiplyScalar(Math.exp(-dt*14));
    const dv=hand.goal.clone().sub(lastGrab).sub(point).multiplyScalar(38)
      .clampLength(0,13).sub(body.velocityAtPoint(point));
    const force=dv.multiplyScalar(mass*(1-Math.exp(-dt*32))/(1+arm.lengthSq()*4.7));
    body.applyImpulseAtPoint(force,point,true);
    body.applyImpulse(new V(0,mass*g*dt,0),true);
    body.setAngvel(vec(body.angvel()).multiplyScalar(Math.exp(-dt*4)),true);
    quiet=0;
  }
  function quietBend(){
    // Even a strongly vibrating handle passes through zero twice per cycle.
    return flex.lengthSq()+speed.lengthSq()/(omega*omega)<flexTolerance**2;
  }
  function beforeStep(input,dt,frame,g,acc,resting){
    const hand=input?.wood;
    if(!body){
      pry(hand&&!hand.release?hand:null);
      support.prepare(input,frame,dt,acc,load,speed);
      // Damped cantilever. The tip rotates the collision capsule about
      // the mouth, and the mesh follows the curvature between its ends.
      const refit=moved&&!resting&&!placedQ.equals(q);
      if(refit||load.lengthSq()||flex.lengthSq()||speed.lengthSq()||held||slip||slack.lengthSq()){
        integrate(dt);
        const axis=up.clone().add(slack).addScaledVector(flex,support.turn).normalize();
        q.setFromUnitVectors(up,axis);
        p.copy(seat).addScaledVector(axis,centreY+slip-socketY);
        // Continue the visible ring-down without waking the resting fruit.
        if((!resting||!quietBend())&&(moved||wear||slip||flex.lengthSq()>flexTolerance**2)&&
           (!placedP.equals(p)||!placedQ.equals(q))){
          collider.setTranslationWrtParent(p);collider.setRotationWrtParent(q);
          placedP.copy(p);placedQ.copy(q);
          moved=true;
        }
        if(slip>=depth)detach(frame+Math.round(dt*hz),g);
      }
    }
    if(body){
      load.setScalar(0);held=false;integrate(dt);
      if(hand||!g&&frame%90<Math.round(dt*hz))body.wakeUp();
      drive(hand,dt,acc);
      const drag=g?MathUtils.smoothstep(quiet,.05,.17):0;
      body.setLinearDamping(g?.09+drag*9:.036);
      body.setAngularDamping(g?.33+drag*16:.08);
    }
    const b=body??fruit;
    before.copy(b.linvel());
    vy=0;
    if(g){
      const a=pose();
      if(lowest(a.p,a.q)<table.translation().y+.86){
        tip.copy(up).applyQuaternion(a.q).multiplyScalar(half);
        vy=!body&&tip.y<0?Math.min(0,b.velocityAtPoint(a.p.clone().add(tip)).y):
          Math.min(0,b.velocityAtPoint(a.p.clone().add(tip)).y,b.velocityAtPoint(a.p.clone().sub(tip)).y);
      }
    }
  }
  function integrate(dt){
    const k=Math.round(dt*hz);
    for(let i=0;i<k;i++){
      speed.addScaledVector(load,omega*omega/hz).addScaledVector(flex,-omega*omega/hz)
        .multiplyScalar(Math.exp(-(held?22:14)/hz));
      flex.addScaledVector(speed,1/hz).clampLength(0,.152);
    }
    if(flex.lengthSq()<1e-11&&speed.lengthSq()<1e-8&&!held){flex.setScalar(0);speed.setScalar(0);}
  }
  function strike(v){
    if(body)return;
    speed.addScaledVector(v.clone().setY(0),.42).clampLength(0,8);
  }
  function contact(e,frame,dt){
    const a=e.collider1(),b=e.collider2(),id=collider.handle;
    if(a!==id&&b!==id)return;
    const other=a===id?b:a,ground=other===table.handle;
    const f=e.totalForceMagnitude()*dt;
    if(ground){
      wasOnFloor=true;
      const braced=!body&&support.bear(frame,f,pose(),half);
      if(braced==='held')return;
      if(vy>-.48||frame-lastFloor<.055*hz)return;
      lastFloor=frame;
      normal.copy(up).applyQuaternion(pose().q.invert());
      const side=normal.setY(0).length();
      if(side<.03)normal.set(1,0,0);
      normal.normalize();
      const strength=Math.min(8.5,-vy*(.24+.43*side));
      if(braced)speed.addScaledVector(normal,strength*.42).clampLength(0,4);
      else speed.addScaledVector(normal,strength).clampLength(0,9);
      if(!body)wear=Math.min(1,wear+Math.min(.26,-vy*.011)*(.26+.74*side));
    }else{
      if(f<.001)return;
      const lastEvent=impacts.at(-1);
      if(lastEvent?.other===other&&frame-lastEvent.end<.028*hz){
        lastEvent.end=frame;lastEvent.impulse+=f;return;
      }
      normal.copy(e.totalForce()).applyQuaternion(pose().q.invert()).setY(0).normalize();
      speed.addScaledVector(normal,Math.min(3.5,3*f)).clampLength(0,9);
    }
    const aPose=pose();
    impacts.push({tick:frame,end:frame,other,kind:ground?'floor':other===barrier.handle?'apple':'contact',
      free:!!body,impulse:f,down:ground?-vy:0,low:lowest(aPose.p,aPose.q),wear});
  }
  function record(frame,stride,level){
    if(body){
      const gap=lowest(body.translation(),body.rotation())-level;
      // The solver can alternate supporting ends and skip a force event.
      // Only start rolling resistance after contact. Keep it through such
      // gaps while the full shaft is flat, clear it on lift or a new grip.
      const flat=Math.abs(up.clone().applyQuaternion(body.rotation()).y)<.014;
      quiet=(wasOnFloor||quiet>0)&&flat&&gap<.004&&!lastGrab?quiet+stride/hz:0;
      if(quiet>.32&&!body.isSleeping()){
        // A long thin cylinder can turn at a few rad/s while its rim
        // travels only microns per step. Test both ends and the rim.
        const arm=up.clone().applyQuaternion(body.rotation()).multiplyScalar(half);
        const v=vec(body.linvel()),w=vec(body.angvel());
        const edge=v.length()+w.clone().cross(arm).length()+radius*w.length();
        if(edge<.33)body.sleep();
      }
    }else if(flex.lengthSq()||held){
      const dv=vec(fruit.linvel()).sub(before).applyQuaternion(rot(fruit.rotation()).invert()).setY(0);
      if(!wasOnFloor)speed.addScaledVector(dv.clampLength(0,2.5),-.23).clampLength(0,9);
    }
    wasOnFloor=false;
    const a=timeline.at(-1),b=sample();
    if(body)b.p.y+=Math.max(0,level-lowest(b.p,b.q));
    for(let i=1;i<stride;i++){
      const t=i/stride;
      timeline.push(a.freed!==b.freed?a:{p:a.p.clone().lerp(b.p,t),q:a.q.clone().slerp(b.q,t),
        flex:a.flex.clone().lerp(b.flex,t),slip:lerp(a.slip,b.slip,t),wear:lerp(a.wear,b.wear,t),freed:b.freed});
    }
    timeline.push(b);
  }
  function grip(target){
    if(target){
      if(priorGrip){
        const delta=target.clone().sub(priorGrip).applyQuaternion(rot(fruit.rotation()).invert());
        speed.addScaledVector(delta.setY(0),-.9).clampLength(0,7);
      }
      priorGrip=target;
    }else priorGrip=null;
  }
  return {beforeStep,record,contact,at,grip,strike,impacts,depthInfo,get handle(){return collider.handle;},
    half,get lastSupport(){return support.last;},
    get track(){return timeline;},
    get body(){return body;},get canRest(){return body?body.isSleeping():!held&&quietBend();}};
}
