import {MathUtils} from 'three/webgpu';
import {edge} from './contour.js';
import {mulberry32} from '../../../shared/random.js';

// Track the score on the actual common edge of TWO attached skins. An
// opening can propagate through a junction, then arrest on a thicker back.
// Keep the edge IDs so a later gesture opens the same line in the solid.
export function lipScores(nodes){
  const scored=new Map();
  function adjacent(batch,remaining){
    const near=new Set(),tips=new Set(),links=new Map();
    for(const z of batch){
      for(const q of z.links)if(remaining.has(q))near.add(q);
      for(const p of z.parts)if(p.unbroken)for(const [a,b] of p.boundary){
        tips.add(a);tips.add(b);
      }
    }
    const add=(a,b,line)=>{
      if(!links.has(a))links.set(a,[]);
      links.get(a).push({b,line});
    };
    const zones=new Map([...remaining].map(z=>[z.key,z]));
    for(const z of near)for(const p of z.parts){
      if(!p.cover||p.crown)continue;
      for(let i=0;i<p.boundary.length;i++){
        const right=zones.get(p.cover[i]);
        if(!right||right.crown||right.key<z.key)continue;
        const [a,b]=p.boundary[i];
        if(!nodes.has(a)||!nodes.has(b))continue;
        const line={z,right,id:edge(a,b)};
        add(a,b,line);add(b,a,line);
      }
    }
    return {links,roots:[...tips].filter(i=>links.has(i))};
  }

  function advance(batch,remaining,hit,force,seams){
    const {roots,links}=adjacent(batch,remaining);
    const time=hit.at??0;
    const distance=i=>nodes.get(i).p.distanceToSquared(hit.p);
    roots.sort((a,b)=>distance(a)-distance(b));
    const added=[],fresh=new Set();
    for(const root of roots){
      if(added.length>=(hit.drag||force<1?1:3))break;
      const start=nodes.get(root);
      if(added.some(p=>p.distanceToSquared(start.p)<.052))continue;
      const rnd=mulberry32(root*197+17);
      const reach=(.19+.24*rnd()+.075*force)/Math.sqrt(MathUtils.clamp(start.depth,.6,2));
      const at=.009+Math.min(.046,Math.sqrt(distance(root))*.06);
      let a=root,length=0;
      for(let j=0;j<90&&length<reach;j++){
        const next=links.get(a)?.find(({line})=>!scored.has(line.id));
        if(!next)break;
        const {b,line}=next,dist=nodes.get(a).p.distanceTo(nodes.get(b).p);
        const begin=at+length*.104;
        const stress=1.06*Math.pow(1-length/reach,.67);
        const mark={a,b,stress,type:length<reach*.36?'main':'branch',begin,until:begin+dist*.104};
        if(j===0)added.push(start.p);
        scored.set(line.id,{...line,time,mark});
        fresh.add(line.id);
        a=b;length+=dist;
        if((links.get(a)?.length??0)>2)break;
      }
    }
    for(const [id,line] of scored){
      if(!remaining.has(line.z)||!remaining.has(line.right)){scored.delete(id);continue;}
      const elapsed=Math.max(0,time-line.time);
      const {mark}=line;
      seams.push({...mark,begin:mark.begin-elapsed,until:mark.until-elapsed,
        end:120,onLip:true,fresh:fresh.has(id)});
    }
    return {newScores:added.length,scoredEdges:scored.size};
  }
  advance.has=id=>scored.has(id);
  advance.touches=zone=>{
    for(const line of scored.values())if(line.z===zone||line.right===zone)return true;
    return false;
  };
  return advance;
}
