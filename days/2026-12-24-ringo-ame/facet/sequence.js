import {arena,filmMass,hz,lipSnapshot} from './dynamics.js';
import {primeSkin} from './shell.js';
import {Vector3 as V} from 'three/webgpu';
import {transition,stageAt} from './stage.js';
import {planTipReturn} from './tip-landing.js';

// Delay measured in 360 Hz physics ticks. Both the example and manual hits
// use the same fracture, sensor release and contact solver.
export const example={first:[55,66],second:[66,74],delay:18};
export const tabletopExample={first:[77,96],second:[88,106],delay:300};

export function score(event){
  let size=Infinity,change=Infinity;
  for(const body of event.pair){
    if(!body.before||body.age<1)return 0;
    size=Math.min(size,body.mm);
    change=Math.min(change,new V(...body.after).distanceTo(new V(...body.before)));
  }
  if(!event.point)return 0;
  return size*Math.sqrt(change)*Math.min(1,event.impulse*100);
}

export function sequence(inner,outer,stickX,floor,seed){
  primeSkin(inner,outer);
  const mass=filmMass(inner,outer),create=()=>arena(inner,stickX,floor,mass,null,[],outer);
  let sim=create();
  const history=[];
  const turns=new Map(),commands=new Map();
  // Controls share the rigid-body clock. They are never additional hits.
  // The small sorted list also drives the analytic paths of sugar dust.
  const field={changes:[],stages:[],orbits:[],sweeps:[],base:floor,version:0,get root(){return sim.root;}};
  const gravityAt=k=>field.changes.findLast(c=>c.tick<=k+1e-7)?.g??1;
  const orbitAt=k=>field.orbits.findLast(c=>c.tick<=k+1e-7)?.active??false;
  let pickupYaw,initialPose;
  function start(yaw,pose){
    if(pickupYaw!=null||history.length)return;
    pickupYaw=yaw;initialPose=pose;sim.start(yaw,pose);
  }
  function command(tick,data){
    commands.set(tick,{...commands.get(tick),...data});
  }
  // A change of orbital attraction does not move the table or give the
  // apple a new velocity. Only the detached pieces read this clock.
  function orbit(tick,active){
    fork(tick);
    active=!!active&&gravityAt(tick)===0;
    if(orbitAt(tick)===active)return;
    if(field.orbits.at(-1)?.tick===tick)field.orbits.pop();
    if(orbitAt(tick)!==active)field.orbits.push({tick,active});
    command(tick,{orbit:active});
  }
  function gravity(tick,g,grainLow=Infinity,seat=0,open=false){
    fork(tick);
    const {changes,stages}=field;
    if(changes.at(-1)?.tick===tick)changes.pop();
    if(stages.at(-1)?.tick===tick)stages.pop();
    const prev=gravityAt(tick);
    if(prev!==g)changes.push({tick,g});
    if((prev===0)!==(g===0)){
      const depth=g>0?sim.depth():null;
      if(depth)depth.low=Math.min(depth.low,grainLow);
      const stage=transition(field,tick,g>0,hz,depth);
      if(g>0)planTipReturn(stage,sim,tick,hz);
      if(open&&!g&&tick===0)Object.assign(stage.from,{open:1,light:1,y:floor-1.24});
      // The reduced collision hull may sit just inside the visible
      // coating. Record its final mesh correction for a seamless lift.
      if(!g&&seat>0)stage.seat=seat;
      stages.push(stage);
    }
    field.version++;
    command(tick,{g,stage:stages.at(-1)});
    if(g>0)orbit(tick,false);
  }
  function carry(from,to,target,velocity,grip){
    fork(from);
    // The requested pose is held only through this sample window.
    // A release is an input impulse at one tick, never a pose reset.
    if(velocity)command(from,{throw:velocity.clone(),grip:grip?.clone()});
    else for(let i=from;i<to;i++)command(i,{carry:target.clone()});
    sim.advance(to,turns,commands);
  }
  // One immutable command per finger sample. The recorded body key
  // survives a fork even when Rapier recreates all body handles.
  function finger(from,to,k){
    fork(from);
    if(k.release){
      command(from,{finger:k});
      if(k.flick&&orbitAt(from)){
        const point=k.flick.at.clone().sub(sim.root[from].p);
        sweep(from,{point,dir:k.flick.dir,power:k.flick.power,strength:k.strength,hit:k.hit,id:k.id});
      }
    }
    else for(let i=from;i<to;i++)command(i,{finger:k});
    sim.advance(to,turns,commands);
  }
  // Several pointer samples can arrive within one physics tick.
  function sweep(tick,s){
    if(!orbitAt(tick))return;
    fork(tick);
    field.sweeps.push({tick,s});
    command(tick,{sweeps:[...(commands.get(tick)?.sweeps??[]),s]});
  }
  const items=[];
  const reset=()=>{
    sim.free();
    sim=create();history.length=items.length=0;turns.clear();commands.clear();pickupYaw=initialPose=undefined;
    field.sweeps.length=field.changes.length=field.stages.length=field.orbits.length=0;field.version++;
  };
  function fork(tick){
    // If a user plays back a recent flight and intervenes in it, reproduce
    // the solver up to that moment, with no later impulses left in it.
    if(sim.frame>tick){
      for(const key of turns.keys())if(key>tick)turns.delete(key);
      for(const key of commands.keys())if(key>tick)commands.delete(key);
      if(commands.has(tick)){
        const {g,stage,orbit}=commands.get(tick);
        if(g==null&&orbit==null)commands.delete(tick);else commands.set(tick,{g,stage,orbit});
      }
      while(field.changes.at(-1)?.tick>tick){field.changes.pop();field.version++;}
      while(field.stages.at(-1)?.tick>tick)field.stages.pop();
      while(field.orbits.at(-1)?.tick>tick)field.orbits.pop();
      while(field.sweeps.at(-1)?.tick>=tick)field.sweeps.pop();
      sim.free();sim=create();
      if(pickupYaw!=null)sim.start(pickupYaw,initialPose);
      for(const shot of history){
        sim.advance(shot.epoch,turns,commands);
        const b=sim.add(shot.free,shot.hit,shot.force,seed+shot.id-1,shot.heldLips);
        shot.chips=b.chips;
        for(let i=0;i<b.chips.length;i++)shot.flying[i].chip=b.chips[i];
      }
    }
    sim.advance(tick,turns,commands);
  }
  function turn(from,to,delta){
    if(to<=from)return;
    fork(from);
    for(let k=from+1;k<=to;k++)turns.set(k,delta/(to-from));
    sim.advance(to,turns,commands);
  }
  function add(hit,force,parts,tick){
    fork(tick);
    const heldLips=lipSnapshot(parts);
    const b=sim.add(parts,hit,force,seed+history.length,heldLips);
    const free=b.chips.map(c=>c.part);
    const shot={id:b.id,epoch:b.epoch,hit,force,free,heldLips,flying:[],chips:b.chips};
    history.push(shot);
    return shot;
  }
  // Flight contacts are immutable and appended in tick order. A fork or
  // reset creates a new list, so it cannot inherit the old replay or keep
  // the discarded contacts alive. Ground contacts still need later poses.
  const rankings=new WeakMap();
  function best(start=-1,stop=Infinity){
    const events=sim.crossings;
    let rank=rankings.get(events);
    if(!rank||rank.start!==start||stop<rank.stop){
      let lo=0,hi=events.length;
      while(lo<hi){
        const mid=Math.floor((lo+hi)/2);
        if(events[mid].tick<start)lo=mid+1;else hi=mid;
      }
      rank={start,next:lo,event:null,high:0};
      rankings.set(events,rank);
    }
    rank.stop=stop;
    while(rank.next<events.length&&events[rank.next].tick<=stop){
      const e=events[rank.next++];
      if(e.tick<start)continue;
      const s=score(e);
      if(s>rank.high){rank.event=e;rank.high=s;}
    }
    return rank.event;
  }
  // Let a few steps pass before offering a replay. A contact under load
  // is not enough: the old, previously stationary piece must actually move.
  function tabletop(start=-1,stop=Infinity){
    let best=null,high=0;
    for(const e of sim.ground){
      if(e.tick<start||e.tick>stop)continue;
      const [old,fresh]=e.pair;
      if(!old.resting||old.hit===fresh.hit||fresh.resting)continue;
      const c=history[old.hit-1]?.chips.find(chip=>chip.id===old.id);
      const a=c?.track[old.age-1],b=c?.track[old.age+12];
      if(!a||!b)continue;
      const slide=38*a.p.distanceTo(b.p),turn=a.q.angleTo(b.q);
      if(slide<.28&&turn<.12)continue;
      const score=Math.min(12,old.mm,fresh.mm)*Math.sqrt(slide+turn*2);
      if(score>high){best=e;high=score;}
    }
    return best;
  }
  // A camera velocity estimate must not include the hand's pickup.
  // Read the same command history that is trimmed on a seek and re-hit.
  function lastRelease(tick,from){
    for(let i=Math.floor(tick);i>=Math.max(0,from);--i)if(commands.get(i)?.throw)return i;
    return 0;
  }
  function wood(from,to,hand){
    fork(from);
    for(let i=from;i<Math.max(from+1,to);i++)command(i,{wood:hand});
    sim.advance(to,turns,commands);
  }
  return {wood,finger,sweep,lastRelease,field,gravityAt,gravity,orbitAt,orbit,stageAt:tick=>stageAt(field,tick),carry,start,get lifted(){return pickupYaw!=null;},add,history,items,reset,best,tabletop,turn,align:t=>sim.align(t),
    get world(){return sim;},
    get latest(){return history.at(-1);},
    get tick(){return sim.frame;},
    advance(k){sim.advance(Math.ceil(k-1e-7),turns,commands);},
    time(t){return (history.at(-1)?.epoch??0)+t*hz;}
  };
}
