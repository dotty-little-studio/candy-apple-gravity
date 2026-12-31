// In the exhibition only the recent gesture can be revisited. Preserve the
// birth samples used for grain launch, as well as the camera lookback and
// the solver's contact history. Never splice a tick out of the timeline.
export function rollingHistory(hz){
  const freed=new WeakMap();
  let floor=0,next=0,removed=0;
  function trim(a,stop,keep){
    if(!a||stop<=keep)return;
    const from=freed.get(a)??keep,end=Math.min(a.length-keep,stop);
    if(end<=from)return;
    a.fill(undefined,from,end);
    freed.set(a,end);
    removed+=end-from;
  }
  return {
    reset(){floor=next=removed=0;},
    get floor(){return floor;},
    state(){return {first:floor,removed};},
    update(seq,drawn){
      if(seq.tick<next)return;
      next=seq.tick+Math.round(hz/4);
      floor=Math.max(0,seq.tick-10*hz);
      const limit=floor-2*hz;
      if(limit<=0)return;
      trim(seq.world.stick.track,limit,2);
      // Dust uses one fruit pose every 12 ticks. Keep these anchors in case
      // a gravity change invalidates a flake's analytical path.
      const root=seq.world.root,first=freed.get(root)??2;
      for(let k=first;k<limit;k++)if(k%(hz/30)){root[k]=undefined;removed++;}
      freed.set(root,limit);
      for(const c of seq.world.chips)if(!c.fine)trim(c.track,limit-c.frame,2);
      for(const part of drawn){
        const free=(part.parent?part:part.chip?.motion)?.free;
        if(free)trim(free.path,Math.floor((limit-free.start)*30/hz),2);
      }
    }
  };
}
