import {Vector3} from 'three/webgpu';

// Observe the solver without enabling collision events on the whole fruit.
// A return can start with the stick braced against the stone for many ticks.
// The fruit has its own contact, independent of the stick and the camera.
export function tableImpacts(world,fruit,stick,table,root,hz){
  const hits=[];
  let armed=false;
  function observe(frame,stride,solid,level){
    const pose=root[frame];
    // Rearm after a lift, never for successive facets of the rolling apple.
    if(!solid||pose.p.y-level>1.28){armed=true;return;}
    if(!armed)return;
    const prior=root[frame-1];
    let hit;
    world.contactPairsWith(table,c=>{
      if(c.handle===stick.handle||c.parent()?.handle!==fruit.handle||c.isSensor())return;
      world.contactPair(c,table,m=>{
        if(!m.numSolverContacts())return;
        armed=false;
        if(!prior)return;
        // Measure vertical speed at the actual contact, including rotation.
        // Both poses precede the collision, before the solver arrests the fall.
        const point=new Vector3().copy(m.solverContactPoint(0));
        const old=point.clone().sub(pose.p).applyQuaternion(pose.q.clone().invert())
          .applyQuaternion(prior.q).add(prior.p);
        const speed=(old.y-point.y)*hz*.038;
        if(speed>(hit?.speed??.045))hit={tick:frame+stride,speed,point:point.toArray()};
      });
    });
    if(hit)hits.push(hit);
  }
  return {observe,hits};
}
