import {Vector3} from 'three/webgpu';
import {innerReach,outerReach} from './orbits.js';

// Look along the plane in which a pull on the stick actually moves the
// apple. A bright shard far behind it can be impossible to reach by pulling.
export function returnGuide(){
  const p=new Vector3(),weights=new Float64Array(8);
  let direction=-1,next=0,last=-1;
  return function guide(seq,tick,rig,clock,active){
    if(!active||tick<last||clock<next-.13){
      next=0;direction=-1;
    }
    last=tick;
    if(!active)return;
    if(clock<next)return direction;
    next=clock+.12;
    const k=Math.floor(tick),fruit=seq.world.root[k]?.p;
    if(!fruit)return direction=-1;
    weights.fill(0);
    for(const {chip:c,released,split} of seq.items){
      if(!released||split||c.fine||c.part.radius<.046||
        c.part.kind==='grit'||c.part.kind==='dust')continue;
      const pos=c.track[k-c.frame]?.p;
      if(!pos)continue;
      p.subVectors(pos,fruit).applyQuaternion(rig.quaternion);
      const r=Math.hypot(p.x,p.y);
      if(Math.abs(p.z)>=outerReach||r<.55||p.length()<innerReach)continue;
      // Vote for one actual group. Averaging opposing groups would point
      // into an empty gap. Prefer the largest gain within a short pull.
      const gain=1-Math.max(0,Math.abs(p.z)-innerReach)/(outerReach-innerReach);
      const w=gain/(1+r/outerReach);
      const a=(8+Math.atan2(-p.y,p.x)*4/Math.PI)%8,i=Math.floor(a),u=a-i;
      weights[i]+=w*(1-u);weights[(i+1)%8]+=w*u;
    }
    let best=-1,score=0;
    for(let i=0;i<8;i++){
      const n=(weights[i]+.32*(weights[(i+7)%8]+weights[(i+1)%8]))*(i===direction?1.32:1);
      if(n>score){best=i;score=n;}
    }
    return direction=best;
  };
}
