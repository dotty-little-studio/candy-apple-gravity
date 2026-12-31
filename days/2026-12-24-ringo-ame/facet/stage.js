import {MathUtils} from 'three/webgpu';
import {landingPlan,supportAt} from './landing-plane.js';
import {releaseHeight,fallingRoom} from './room-motion.js';

const {smoothstep,lerp,clamp}=MathUtils;

// Same slow loss as the free fruit. A stationary lift has no shared fall.
export function fallVelocity(stage,tick,hz,out){
  return stage?.fall?out.copy(stage.fall).multiplyScalar(Math.exp(-.018*(tick-stage.tick)/hz)):null;
}

// An interrupted landing can leave a plate in fast descent just as the
// fruit rebounds. Keep the drift component when the room takes over the
// fall. Leave slow motion untouched and ease out the impact impulse.
export function liftSpeed(v,amount,limit=.90){
  const knee=.6*limit,excess=Math.abs(v)-knee;
  if(!(excess>0&&amount>0))return v;
  return lerp(v,Math.sign(v)*(knee+(limit-knee)*Math.tanh(excess/(limit-knee))),amount);
}

// Sideways recoil survives contact too. The orbiting glass should keep
// its tangential speed. The heavier rolling fruit needs much less drift.
export function liftVelocity(v,amount,rolling=false){
  const lateral=Math.hypot(v.x,v.z);
  if(lateral){
    const scale=liftSpeed(lateral,amount,rolling?.48:2.05)/lateral;
    v.x*=scale;v.z*=scale;
  }
  v.y=liftSpeed(v.y,amount);
  return v;
}

// A recorded stage change lives on the physics clock, like a strike.
// The collision plane is absent throughout 0 G, even while the marble
// is still visible. Heights here are in the non-rotating table frame.
export function stageAt(field,tick){
  const e=field.stages.findLast(s=>s.tick<=tick+1e-7);
  if(!e)return {solid:true,level:field.base,home:field.base,y:field.base,open:0,light:0};
  const {solid,level,from}=e;
  const t=clamp((tick-e.tick)/e.span,0,1);
  if(!solid){
    const away=smoothstep(t,.075,.96);
    return fallingRoom(field,e,tick,away,{solid,level,home:from.home,y:lerp(from.y,level-1.24,away),
      seat:(e.seat??0)*clamp(1-(tick-e.tick),0,1),
      open:lerp(from.open,1,smoothstep(t,.16,1)),
      light:lerp(from.light,1,smoothstep(t,.04,.87))});
  }
  // Approach from below. The stone is in place before impact.
  const supportY=supportAt(e,tick);
  const y=lerp(e.startY,level,smoothstep(t,0,.74));
  return {solid,level,supportY,pan:from.pan,y:e.catchY==null?y:Math.min(supportY,y),
    home:lerp(from.home,level,smoothstep(t,.50,1)),
    open:from.open*(1-smoothstep(t,.01,.86)),
    light:from.light*(1-smoothstep(t,.15,1))};
}

export function transition(field,tick,solid,hz,depth){
  const from=stageAt(field,tick);
  if(!solid){
    const landing=field.stages.at(-1);
    const interrupted=landing?.solid&&pullAt(landing,tick)>0?
      1-smoothstep((tick-landing.tick)/hz,.68,1.18):0;
    return {tick,solid,from,level:from.level,span:Math.round(1.6*hz),releaseY:releaseHeight(field,tick,hz),
      interrupted,landingTick:landing?.tick};
  }
  return {tick,solid,from,...landingPlan(from,depth,hz)};
}

// Ease the pull in as the floor returns. Sample identical plateaux for
// Rapier and analytical grain flight. The hit-time C curve stays intact.
export const rampSteps=24;
export function pullAt(stage,tick){
  if(!stage?.solid||tick>=stage.tick+stage.span)return 1;
  const i=Math.floor((tick-stage.tick)*rampSteps/stage.span);
  return smoothstep(i/rampSteps,.46,.96);
}

// Share the same acceleration changes with all analytical specks.
export function intervals(field){
  if(!field.stages?.length)return field.changes;
  if(field.cached===field.version)return field.intervals;
  const ticks=new Set(field.changes.map(c=>c.tick));
  for(const s of field.stages)if(s.solid){
    for(let i=1;i<=rampSteps;i++)ticks.add(s.tick+Math.ceil(i*s.span/rampSteps));
  }
  field.cached=field.version;
  field.intervals=[...ticks].sort((a,b)=>a-b).map(tick=>{
    const stage=field.stages.findLast(e=>e.tick<=tick);
    const g=field.changes.findLast(c=>c.tick<=tick)?.g??1;
    const ground=g===0?-Infinity:stage?supportAt(stage,tick)-field.base:0;
    const lift=stage?.tick===tick?stage.interrupted:0;
    return {tick,g:g*pullAt(stage,tick),ground,lift,landingTick:stage?.landingTick};
  });
  return field.intervals;
}
