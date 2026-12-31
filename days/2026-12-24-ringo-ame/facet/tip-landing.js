import R from '@dimforge/rapier3d-compat';
import {Vector3 as V, Quaternion as Q, MathUtils} from 'three/webgpu';

const {clamp,lerp,smoothstep}=MathUtils;
const up=new V(0,1,0);

// Forecast only the framing and the floor reveal. Rapier decides whether
// the attached tip really touches, and when it stops bearing weight.
export function planTipReturn(stage,sim,tick,hz){
  if(sim.stick.body)return;
  const start=sim.root[tick],wood=sim.stick.at(tick);
  if(!start||wood.freed>=0)return;
  const n=Math.min(tick,Math.round(.08*hz)),prior=sim.root[tick-n];
  const q=start.q.clone().normalize();
  if(n&&prior){
    const delta=prior.q.clone().normalize().invert().multiply(q);
    const angle=delta.angleTo(new Q());
    if(angle>1e-6)q.multiply(new Q().slerp(delta,Math.min(.28*hz/n,.38/angle)));
  }
  const offset=new V(0,sim.stick.half,0).applyQuaternion(wood.q).add(wood.p);
  const reach=-offset.applyQuaternion(q).y;
  const tip=smoothstep(reach,1.03,1.45);
  if(!tip)return;
  stage.tip=tip;
  // The whole scene still shares one acceleration ramp. Keep the original
  // low-water mark, including any shard already below the skewer.
  stage.span=Math.max(1,Math.round(stage.span*(1-.34*tip)));
}

// Leave headroom for the rotating handle and room *below* the fruit to
// fall into. Work in table coordinates, so the reference point does not
// descend with the apple. The existing follow view is the starting and
// ending pose. Nothing here depends on which display frames were drawn.
export function frameTipReturn(camera,seq,pose,fruit,tick,hz,screenHeight){
  const stages=seq.field.stages;
  const i=stages.findLastIndex(e=>e.tick<=tick&&e.solid);
  if(i<0)return;
  const stage=stages[i],age=(tick-stage.tick)/hz;
  if(!stage.tip||age>=2.2)return;
  const start=seq.world.root[stage.tick];
  if(!start)return;
  const impact=seq.world.stick.impacts.find(e=>e.kind==='floor'&&!e.free&&e.tick>=stage.tick&&e.tick<=tick);
  const end=impact?(impact.tick-stage.tick)/hz+.4:Math.max(.65,stage.span/hz+.32);
  const release=stages[i+1]?.tick;
  const lift=release!=null?1-smoothstep((tick-release)/hz,0,.26):1;
  const mix=stage.tip*lift*smoothstep(age,0,.28)*(1-smoothstep(age,end,end+.94));
  if(!mix)return;
  const descent=smoothstep((tick-stage.tick)/stage.span,.68,1.03);
  const origin=fruit.position.clone().applyQuaternion(pose.q);
  const aim=start.p.clone();
  aim.y-=clamp((aim.y-stage.level-1)*.3,.26,1.05)*lerp(.78,1,descent);
  aim.applyQuaternion(pose.q);
  const zoom=Math.min(camera.zoom,camera.right/2.36,camera.top/2.96);
  const width=camera.right/zoom,height=camera.top/zoom;
  // Keep the tip and the contact shadow above the instructions. Portrait
  // screens already have enough vertical space, so retain a closer shot.
  const safeBottom=screenHeight<=570&&width>height?89:clamp(screenHeight*.048+94,82,155);
  const margin=Math.max(0,2.4-height*(1-2*safeBottom/screenHeight));
  const reserve=margin*descent;
  // A diagonal throw can run past the original planting point. Soften
  // the edge of the frame instead of letting either end disappear.
  const bias=(x,limit)=>limit*Math.tanh(x/limit);
  const dx=bias(aim.x-origin.x,Math.min(1.13,width*.31));
  const dy=bias(aim.y-origin.y,Math.min(1.5,height*.46));
  camera.position.x=lerp(camera.position.x,origin.x+dx,mix);
  camera.position.y=lerp(camera.position.y,origin.y+dy-reserve,mix);
  camera.zoom=lerp(camera.zoom,zoom,mix);
}

// An attached tip in compression is less elastic than a loose bouncing
// stick. The solver's normal impulse loads the wood, and the existing
// cantilever releases that energy when contact ends.
export function tipSupport(fruit,collider,hz){
  const direction=new V(),loading=new V();
  let stage=null,pressed=false,weight=0,last=-Infinity,turn=1;
  function material(on){
    if(on===pressed)return;
    pressed=on;
    collider.setRestitution(on ? .025 : .33);
    collider.setRestitutionCombineRule(on?R.CoefficientCombineRule.Min:R.CoefficientCombineRule.Average);
    collider.setFriction(on ? .78 : .46);
  }
  function prepare(input,frame,dt,acc,load,speed){
    if(input?.g!=null){
      stage=input.stage?.tip?input.stage:null;
      last=-Infinity;loading.setScalar(0);
    }
    if(turn!==1&&frame-last>.073*hz)turn=lerp(turn,1,1-Math.exp(-dt*30));
    if(!stage&&!pressed)return;
    const height=stage?fruit.translation().y-stage.level:0;
    if(!stage||frame-stage.tick>hz*1.8||input?.wood||input?.carry||height<1.13){
      material(false);stage=null;return;
    }
    material(true);
    weight=fruit.mass()*acc*dt;
    if(frame-last>.008*hz)loading.multiplyScalar(Math.exp(-dt*70));
    load.add(loading);
    if(frame-last<.065*hz)speed.multiplyScalar(Math.exp(-dt*25));
  }
  function bear(frame,impulse,pose,half){
    if(!pressed||weight<=0)return false;
    // The horizontal lever from the actual COM to the bottom cap selects
    // which way a nearly upright stick bows. Keep that plane through
    // small contact gaps, including the first rock over dead centre.
    const tip=up.clone().applyQuaternion(pose.q).multiplyScalar(half).add(pose.p);
    if(tip.y>fruit.translation().y-1.04)return false;
    const inv=new Q().copy(fruit.rotation()).invert();
    const lever=tip.sub(fruit.worldCom()).setY(0).applyQuaternion(inv).setY(0);
    const fresh=frame-last>.044*hz;
    if(fresh){
      direction.copy(lever);
      if(direction.lengthSq()<1e-6)direction.copy(fruit.linvel()).negate().setY(0).applyQuaternion(inv).setY(0);
      direction.normalize();
    }
    // A planted end lets the middle bow without sweeping the contact cap
    // through the table. More of the bend is taken up by the chord as
    // the shaft approaches vertical and the lever approaches zero.
    turn=lerp(.48,.065,smoothstep(lever.length(),.025,.66));
    last=frame;
    const normalLoad=clamp(impulse/weight,0,1.10);
    const strain=(.088+.027*smoothstep(lever.length(),.08,.9))*normalLoad;
    loading.copy(direction).multiplyScalar(strain);
    return fresh?'strike':'held';
  }
  return {prepare,bear,get turn(){return turn;},get last(){return last;}};
}
