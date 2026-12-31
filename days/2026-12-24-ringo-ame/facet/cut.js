import {Vector3 as V,Triangle,MathUtils} from 'three/webgpu';

const key=(a,b)=>a<b?a*1000000+b:b*1000000+a;
// The picker and the cut must agree on how far a tap can reach into a hole.
export const rimTolerance=1.25/38;
// A single seam-free cylinder. Interpolate on the *short* arc of the
// material chart, even on a triangle between columns 255 and 0.
export const arc=d=>d>Math.PI?d-2*Math.PI:d< -Math.PI?d+2*Math.PI:d;
const area2=(a,b,c)=>Math.abs(arc(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*arc(c.x-a.x));
const stride=257;
const firstRow=5,lastRow=149;
const weld=i=>i%stride===256?i-256:i;

// Each material point has the *same* barycentric weights on the inside and
// outside of the original coating. No resampling of the apple profile.
export function filmMesh(inner,outer){
  const nodes=new Map(),rest=[],base=[],cells=[{id:0,tris:base}];
  const vertex=i=>{
    if(!nodes.has(i)){
      const p=new V().fromBufferAttribute(outer.attributes.position,i);
      const back=new V().fromBufferAttribute(inner.attributes.position,i);
      const n=new V().fromBufferAttribute(outer.attributes.normal,i);
      nodes.set(i,{id:i,x:(i%stride-74)*Math.PI/128,y:(85-Math.floor(i/stride))*.017,
        src:[[i,1]],p,n,depth:p.distanceTo(back)*38});
    }
    return nodes.get(i);
  };
  const indices=outer.index.array;
  for(let i=0;i<indices.length;i+=3){
    const tri=[indices[i],indices[i+1],indices[i+2]];
    if(tri.every(id=>id>=firstRow*stride&&id<(lastRow+1)*stride)){
      for(let j=0;j<3;j++)tri[j]=weld(tri[j]);
      base.push(...tri);
      for(const id of tri)vertex(id);
    }else rest.push(...tri);
  }
  const original=base.slice(),begin=inner.attributes.position.count;
  let next=begin,lastEdges;
  // The mother sheet spans the grid. Avoid hashing every signed distance.
  let distances=new Float64Array(begin+8192);
  // Conforming the large intact surface after every fine chip is expensive.
  // Edge splits form a tree, so apply them in one pass before reading it.
  const pending=new Map();
  pending.ends=new Set();
  // An old patch only needs conforming when the new cut splits one of
  // its edges. A conservative point-to-cell index also covers junctions.
  const owners=new Map(),outlines=new WeakMap();
  function register(cell){
    cell.reach=0;
    for(const id of cell.tris){
      if(!owners.has(id))owners.set(id,new Set());
      owners.get(id).add(cell);
    }
  }
  function flush(){
    if(!pending.size)return;
    cells[0].tris=conform(cells[0].tris,pending);
    pending.clear();pending.ends.clear();
  }
  function reset(){
    owners.clear();lastEdges=null;pending.clear();pending.ends.clear();
    cells.length=1;cells[0].tris=original.slice();
    while(next>begin)nodes.delete(--next);
  }
  function point(a,b,t){
    const weights=new Map();
    for(const [i,w] of a.src)weights.set(i,w*(1-t));
    for(const [i,w] of b.src)weights.set(i,(weights.get(i)||0)+w*t);
    const id=next++;
    nodes.set(id,{id,x:a.x+arc(b.x-a.x)*t,y:MathUtils.lerp(a.y,b.y,t),src:[...weights],
      p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t).normalize(),depth:MathUtils.lerp(a.depth,b.depth,t)});
    return id;
  }
  function area(tris){
    let sum=0;
    for(let i=0;i<tris.length;i+=3)sum+=area2(nodes.get(tris[i]),nodes.get(tris[i+1]),nodes.get(tris[i+2]));
    return .5*sum;
  }
  // A scored path can strike an older seam. Insert the identical vertex
  // in its neighbour to avoid cracks or dangling wall triangles there.
  function conform(tris,splits){
    let out;
    function append(a,b,c){
      const ab=splits.get(key(a,b)),bc=splits.get(key(b,c)),ca=splits.get(key(c,a));
      if(ab){append(a,ab,c);append(ab,b,c);}
      else if(bc){append(b,bc,a);append(bc,c,a);}
      else if(ca){append(c,ca,b);append(ca,a,b);}
      else out.push(a,b,c);
    }
    // Skip old islands and uncut spans, preserving triangle order.
    let start=0;
    const appendRange=end=>{for(let k=start;k<end;k++)out.push(tris[k]);};
    const ends=splits.ends;
    for(let i=0;i<tris.length;i+=3){
      const a=tris[i],b=tris[i+1],c=tris[i+2];
      if(!ends.has(a)&&!ends.has(b))continue;
      if(!splits.has(key(a,b))&&!splits.has(key(b,c))&&!splits.has(key(c,a)))continue;
      out??=[];appendRange(i);append(a,b,c);start=i+3;
    }
    if(!out)return tris;
    appendRange(tris.length);
    return out;
  }
  // Separate islands by shared edge, not just a common point. A crack
  // that runs into a hole cannot pull the far side off as the same plate.
  function components(tris){
    const parent=new Int32Array(tris.length/3),edges=new Map();
    const root=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;};
    for(let i=0;i<parent.length;i++){
      parent[i]=i;
      for(let j=0;j<3;j++){
        const k=key(tris[i*3+j],tris[i*3+(j+1)%3]);
        if(edges.has(k))parent[root(i)]=root(edges.get(k));else edges.set(k,i);
      }
    }
    const groups=new Map();
    for(let i=0;i<parent.length;i++){
      const k=root(i);
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(tris[3*i],tris[3*i+1],tris[3*i+2]);
    }
    return [...groups.values()].map(tris=>({area:area(tris),tris})).sort((a,b)=>b.area-a.area);
  }
  // Clip only the requested patch. Zero crossings lie on source edges,
  // and both polygons retain their exact input winding.
  function cut(cell,field,min,site,max=Infinity,radius=.9){
    if(!cell.id)flush();
    const splits=new Map(),values=cell.id?new Map():null,inside=[],outside=[],start=next;
    splits.ends=new Set();
    if(!cell.id){
      if(distances.length<next)distances=new Float64Array(next*2);
      distances.fill(0,0,next);
      // The score function is inactive outside this ball. Test
      // packed positions first and skip map lookups and noise there.
      if(site){
        const pos=outer.attributes.position.array;
        for(let i=firstRow*stride,k=3*i;i<(lastRow+1)*stride;i++,k+=3){
          const x=pos[k]-site.x,y=pos[k+1]-site.y,z=pos[k+2]-site.z;
          distances[i]=x*x+y*y+z*z>radius*radius?1:field(nodes.get(weld(i)));
          if(Math.abs(distances[i])<1e-8)distances[i]=1e-8;
        }
      }
    }
    function score(i){
      if(!values){
        if(distances[i]!==0)return distances[i];
        const d=field(nodes.get(i));
        return distances[i]=Math.abs(d)<1e-8?1e-8:d;
      }
      if(!values.has(i)){
        const v=nodes.get(i);
        const d=field(v);
        values.set(i,Math.abs(d)<1e-8?1e-8:d);
      }
      return values.get(i);
    }
    const tris=cell.tris;
    let startCopy=0;
    const keep=to=>{for(let k=startCopy;k<to;k++)outside.push(tris[k]);};
    for(let i=0;i<tris.length;i+=3){
      const a=tris[i],b=tris[i+1],c=tris[i+2];
      if(!values&&distances[a]>0&&distances[b]>0&&distances[c]>0)continue;
      const d=score(a),e=score(b),f=score(c);
      if(d>=0&&e>=0&&f>=0)continue;
      keep(i);startCopy=i+3;
      if(d<0&&e<0&&f<0){inside.push(a,b,c);continue;}
      const pos=[],neg=[];
      for(let j=0;j<3;j++){
        const x=tris[i+j],y=tris[i+(j+1)%3],dx=score(x),dy=score(y);
        (dx<0?neg:pos).push(x);
        if((dx<0)===(dy<0))continue;
        const k=key(x,y);
        if(!splits.has(k)){
          splits.set(k,point(nodes.get(x),nodes.get(y),MathUtils.clamp(dx/(dx-dy),.001,.999)));
          splits.ends.add(x);splits.ends.add(y);
        }
        pos.push(splits.get(k));neg.push(splits.get(k));
      }
      for(let j=2;j<pos.length;j++)outside.push(pos[0],pos[j-1],pos[j]);
      for(let j=2;j<neg.length;j++)inside.push(neg[0],neg[j-1],neg[j]);
    }
    keep(tris.length);
    const islands=components(inside);
    if(site&&islands.length>1){
      // An old opening can divide even a short tap. The loaded side is
      // the face under the contact, regardless of the areas either side.
      // Distance to vertices would favour a finely chipped opposite rim.
      const triangle=new Triangle(),point=new V();
      let closest=Infinity,selected=0;
      for(let j=0;j<islands.length&&closest>1e-14;j++){
        const ids=islands[j].tris;
        for(let i=0;i<ids.length&&closest>1e-14;i+=3){
          triangle.set(nodes.get(ids[i]).p,nodes.get(ids[i+1]).p,nodes.get(ids[i+2]).p);
          const d=triangle.closestPointToPoint(site,point).distanceToSquared(site);
          if(d<closest){closest=d;selected=j;}
        }
      }
      if(selected)islands.unshift(islands.splice(selected,1)[0]);
    }
    const [plate,...scraps]=islands;
    if(!plate||plate.area<min||plate.area>max||!outside.length||cell.id&&
       (area(outside)<min||components(outside).length>1)){
      while(next>start)nodes.delete(--next);
      return null;
    }
    for(const scrap of scraps)for(const i of scrap.tris)outside.push(i);
    lastEdges=null;
    if(cell.id){
      for(const [edge,point] of splits)pending.set(edge,point);
      for(const id of splits.ends)pending.ends.add(id);
    }
    const nearby=new Set();
    for(const id of splits.ends){
      const touching=owners.get(id);
      if(touching)for(const c of touching)if(c!==cell)nearby.add(c);
    }
    for(const c of nearby){
      const joined=conform(c.tris,splits);
      if(joined!==c.tris){c.tris=joined;register(c);}
    }
    cell.tris=outside;
    if(cell.id){cell.area=area(outside);register(cell);}
    plate.id=cells.length;cells.push(plate);register(plate);
    return plate;
  }
  function outline(tris){
    if(outlines.has(tris))return outlines.get(tris);
    const links=new Map();
    for(let i=0;i<tris.length;i+=3)for(let j=0;j<3;j++){
      const a=tris[i+j],b=tris[i+(j+1)%3],k=key(a,b);
      if(!links.delete(k))links.set(k,{a,b,k});
    }
    const result=Array.from(links.values());
    outlines.set(tris,result);
    return result;
  }
  // Read the rim immediately after clipping and before making any grit.
  // An owner at a corner alone is not a bond. Check the complete edge
  // against the neighbour's current outline, including conforming cuts.
  function rimOf(cell){
    const rim=outline(cell.tris),near=new Set(),across=new Map();
    for(const {a} of rim)for(const c of owners.get(a)??[]){
      if(c!==cell)near.add(c);
    }
    for(const other of near)for(const {k} of outline(other.tris))across.set(k,other.id);
    return rim.map(({a,b,k})=>({a:nodes.get(a),b:nodes.get(b),other:across.get(k)}));
  }
  function borders(){
    if(lastEdges)return lastEdges;
    flush();
    // Preserve material triangle order. Collider sampling and the diagonal
    // of each bevel must be stable when we extend the chart to the back.
    const edges=new Map();
    const touched=new Uint8Array(next);
    for(const c of cells)if(c.id)for(const {a,b} of outline(c.tris)){
      touched[a]=1;touched[b]=1;
    }
    const tris=cells[0].tris;
    for(let i=0;i<tris.length;i+=3){
      if(touched[tris[i]]+touched[tris[i+1]]+touched[tris[i+2]]<2)continue;
      for(let j=0;j<3;j++){
        const a=tris[i+j],b=tris[i+(j+1)%3];
        if(!touched[a]||!touched[b])continue;
        const k=key(a,b);
        if(!edges.delete(k))edges.set(k,{a,b,id:0});
      }
    }
    for(const {id,tris} of cells)if(id)for(const {a,b,k} of outline(tris)){
      const pair=edges.get(k);
      if(!pair)edges.set(k,{a,b,id});
      else pair.other=id;
    }
    return lastEdges=edges;
  }
  return {inner,outer,nodes,rest,cells,cut,borders,rimOf,area,reset,permanent:true,get crossings(){return next-begin;}};
}
