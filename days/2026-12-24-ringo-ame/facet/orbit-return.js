import {MathUtils} from 'three/webgpu';

const {lerp,smoothstep}=MathUtils;
const driftEnd=1.42,landingEnd=2.22;

// The ring is an excursion from the current follow shot. Replay the
// recorded control edges, never a lerp from the previous render. An
// interrupted transition starts with exactly the old view's weight.
export function orbitWeight({orbits,stages},origin,tick,hz){
  let at=origin,from=0,active=true,delay=.30,end=1.98;
  const sample=k=>lerp(from,active?1:0,smoothstep((k-at)/hz,delay,end));
  let i=0,j=0;
  while(i<orbits.length||j<stages.length){
    // Going straight from a ring to the table records two edges at the
    // same tick. A lift during the fall records only a stage change.
    const k=Math.min(orbits[i]?.tick??Infinity,stages[j]?.tick??Infinity);
    if(k>tick)break;
    const orbit=orbits[i]?.tick===k?orbits[i++]:null;
    const stage=stages[j]?.tick===k?stages[j++]:null;
    if(k<=origin)continue;
    from=sample(k);at=k;
    active=orbit?.active??active;
    if(active){
      // A brief visit from the close shot must not start a late pullback.
      delay=.30*(1-from);end=delay+1.68;
    }else if(stage?.solid){
      // Leave room for the returning surface, impact and first bounce.
      // Finish before the shortest 2.4 s tabletop playback can pause.
      delay=Math.max(.48,(stage.span??.48*hz)/hz+.18);end=landingEnd;
    }else{
      // In free flight reveal the existing drift / thrown-shard shot.
      delay=.06;end=driftEnd;
    }
  }
  return sample(tick);
}

// A grip can outlast the whole return. The visible scale is still the
// pickup scale, so give a large change more time once the hand opens.
export function returning(field,tick,hz){
  const edge=field.orbits.findLast(e=>e.tick<=tick);
  return edge&&!edge.active&&tick-edge.tick<landingEnd*hz;
}

export function releaseView(lock,field,tick,hz){
  const edge=field.orbits.findLast(e=>e.tick<=tick);
  if(!edge||edge.active||lock.from>=edge.tick+landingEnd*hz)return;
  const gap=smoothstep(1-lock.zoom,.12,.62);
  lock.recover=Math.max(lock.recover,.27+.69*gap);
}
