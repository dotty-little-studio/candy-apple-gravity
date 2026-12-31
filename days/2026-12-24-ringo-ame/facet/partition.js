import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';
const field=new ImprovedNoise();
import * as T from 'three/webgpu';
import {mulberry32} from '../../../shared/random.js';

// Work in a local strip of the existing latitude mesh, away from its seam,
// stem and rolled foot. Units are approximately one fruit radius.
// Use the angular seam opposite the impact. The native UVs are preserved.
const wrap=x=>x-256*Math.round(x/256);
const mix=(a,b,t)=>a+(b-a)*t;
function sites(seed,heading){
  const random=mulberry32(seed), list=[[0,0]];
  // Crush zone, long transition flakes and an uneven perimeter of larger plates.
  for(const [count,r,phase] of [[7,.035,.1],[7,.114,.31],[8,.297,.07],[10,.515,.39],[13,.77,.12]]){
    for(let i=0;i<count;i++){
      const a=(i+.53*(random()-.5))*Math.PI*2/count+phase;
      const d=r*(.78+.42*random());
      list.push([d*Math.cos(a),d*Math.sin(a)]);
    }
  }
  // Short pairs break up the lip of the principal plates.
  for(const [x,y] of [[.28,.19],[-.08,.37],[.12,-.24],[-.32,-.13]]){
    for(let i=0;i<5;i++)list.push([x+(i-2)*.033,y+.035*Math.sin(1.7*i)+random()*.013]);
  }
  // Small flakes along a shear line aligned with the stroke.
  for(let i=-5;i<=5;i++)list.push([i*.016,.009*(random()-.5)+i*i*.0009]);
  const c=Math.cos(heading),s=Math.sin(heading);
  return list.map(([x,y])=>[c*x-s*y,s*x+c*y]);
}

// The minimum of linearly interpolated site distances partitions each
// source triangle exactly. Neighbours agree on every crossing, even at
// three-way junctions. No nearest-face staircase and no resculpting.
export function partition(inner,outer,hit,seed=26,layout){
  const mode="C",points=layout??sites(seed,hit.heading), nodes=new Map(), generated=new Map(), edges=new Map();
  const ip=inner.attributes.position,op=outer.attributes.position;
  const sx=Math.max(.016,Math.hypot(hit.p.x,hit.p.z)*Math.PI/128);
  const chart=i=>[wrap(i%257-hit.col)*sx,(hit.row-Math.floor(i/257))*.017];
  const cells=points.map(([x,y],id)=>({x,y,id,tris:[],links:new Map(),area:0}));
  const rest=[], index=outer.index.array;
  function vertex(id){
    if(nodes.has(id))return nodes.get(id);
    const [x,y]=chart(id),w=mode==='A'?0:1;
    const warp=z=>.057*field.noise(4*x,4*y,z)+.013*field.noise(13*x,13*y,z+9)
      +.0035*field.noise(33*x,33*y,z-5);
    const u=x+w*warp(.37),v=y+w*warp(13.84);
    const d=new Float64Array(points.length);
    let closest=0;
    for(let k=0;k<points.length;k++){
      const point=points[k];
      d[k]=(u-point[0])**2+(v-point[1])**2;
      if(d[k]<d[closest])closest=k;
    }
    // A common, fixed border prevents T-junctions with uncut triangles.
    const row=Math.floor(id/257);
    if(Math.abs(x)>(layout?2.24:.87)||(!layout&&Math.abs(y)>.86)||row<=26||row>=145)d[closest=d.length-1]=-1;
    const p={id,x,y,d,closest,src:[[id,1]],twin:id%257===256?id-256:id};
    nodes.set(id,p);return p;
  }
  let seq=ip.count;
  function store(p){
    if(p.id!==undefined)return p;
    const key=Math.round(p.x*1e8)+','+Math.round(p.y*1e8);
    if(!generated.has(key)){
      p.id=seq++;generated.set(key,p);nodes.set(p.id,p);
    }
    return generated.get(key);
  }
  function intersection(a,b,t){
    if(t<1e-10)return a;
    if(t>1-1e-10)return b;
    const weights=new Map();
    for(const [i,f] of a.src)weights.set(i,f*(1-t));
    for(const [i,f] of b.src)weights.set(i,(weights.get(i)||0)+f*t);
    return {x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),src:[...weights],
      d:a.d.map((v,i)=>mix(v,b.d[i],t))};
  }
  function add(id,poly){
    const cell=cells[id];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      const first=a.twin??a.id,second=b.twin??b.id;
      const key=Math.min(first,second)*1e6+Math.max(first,second);
      const pair=edges.get(key);
      if(pair){
        if(pair.id!==id){
          for(const [s,t] of [[id,pair.id],[pair.id,id]]){
            const links=cells[s].links;
            links.set(t,(links.get(t)||0)+Math.hypot(a.x-b.x,a.y-b.y));
          }
          pair.other=id;
        }else edges.delete(key);
      }else edges.set(key,{a:a.id,b:b.id,id});
    }
    const a=poly[0];
    for(let i=2;i<poly.length;i++){
      const b=poly[i-1],c=poly[i];
      cell.tris.push(a.id,b.id,c.id);
      cell.area+=Math.abs((b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y))*.5;
    }
  }
  for(let k=0;k<index.length;k+=3){
    const a=index[k],b=index[k+1],c=index[k+2],col=a%257,row=Math.floor(a/257);
    if(Math.abs(wrap(col-hit.col))*sx>(layout?2.3:.92)||(!layout&&Math.abs(row-hit.row)*.017>.91)||row<23||row>147){rest.push(a,b,c);continue;}
    const tri=[vertex(a),vertex(b),vertex(c)];
    if(tri.every(p=>p.closest===tri[0].closest)){add(tri[0].closest,tri);continue;}
    const limit=Math.min(...tri.map(p=>Math.max(...tri.map(q=>q.d[p.closest]))));
    const candidates=cells.filter(({id})=>tri.some(p=>p.d[id]<=limit+1e-12));
    for(const {id} of candidates){
      let poly=tri;
      for(const {id:j} of candidates){
        if(j===id||!poly.length)continue;
        const clipped=[];
        for(let i=0;i<poly.length;i++){
          const p=poly[i],q=poly[(i+1)%poly.length];
          const u=p.d[id]-p.d[j],v=q.d[id]-q.d[j];
          if(u<=0)clipped.push(p);
          if((u<0&&v>0)||(u>0&&v<0))clipped.push(intersection(p,q,u/(u-v)));
        }
        poly=clipped;
      }
      const unique=[...new Set(poly.map(store))];
      if(unique.length>=3)add(id,unique);
    }
  }
  for(const edge of edges.values())if(edge.other===undefined)cells[edge.id].fixed=true;
  for(const cell of cells){
    const row=Math.round(hit.row-cell.y/.017);
    const i=257*T.MathUtils.clamp(row,0,148)+(Math.round(hit.col+cell.x/sx)+256)%256;
    if(row<30||row>141)cell.fixed=true;
    cell.p=new T.Vector3().fromBufferAttribute(op,i);
    cell.depth=new T.Vector3().fromBufferAttribute(op,i).distanceTo(new T.Vector3().fromBufferAttribute(ip,i))*38;
  }
  for(const node of nodes.values())delete node.d;
  return {cells,edges,nodes,rest,inner,outer,mode,seed,hit};
}

// A = straight cells; B = waves moving through the curved network;
// C also keeps strong sugar bonds and tests adhesion to skin separately.
export function release(net,force=1,adhesion=1){
  const {cells,mode,seed}=net,random=mulberry32(seed+173);
  const strength=cells.map(()=>.68+random()*.67);
  const travel=cells.map(()=>Infinity),pending=new Set(cells);
  travel[0]=0;
  while(pending.size){
    const s=[...pending].reduce((a,b)=>travel[a.id]<travel[b.id]?a:b);
    pending.delete(s);
    for(const j of s.links.keys()){
      const t=cells[j],cost=Math.hypot(s.x-t.x,s.y-t.y)*(.72+.28*t.depth)*strength[j];
      travel[j]=Math.min(travel[j],travel[s.id]+cost);
    }
  }
  const parent=cells.map(c=>c.id);
  function root(i){while(i!==parent[i])i=parent[i];return i;}
  const size=cells.map(c=>c.area);
  const energy=travel.map(d=>force*Math.exp(-2.3*d));
  if(mode==='C'){
    for(const c of cells){
      for(const [j,len] of c.links){
        if(j<=c.id||c.fixed||cells[j].fixed)continue;
        const bond=(.19+.54*random())*Math.min(1,len/.123);
        const a=root(c.id),b=root(j);
        if(a!==b&&size[a]+size[b]<.235&&Math.max(energy[c.id],energy[j])<bond){
          parent[b]=a;size[a]+=size[b];
        }
      }
    }
  }
  const groups=new Map();
  for(const c of cells){
    const id=root(c.id);
    if(!groups.has(id))groups.set(id,{id,area:0,load:0,hold:0,arrival:Infinity});
    const g=groups.get(id);
    g.area+=c.area;g.load+=c.area*energy[c.id];
    const tack=c.area<.011&&strength[c.id]>1.06?2:1;
    g.hold+=c.area*strength[c.id]*Math.sqrt(c.depth)*.43*adhesion*tack;
    g.arrival=Math.min(g.arrival,travel[c.id]);
    if(c.fixed||Math.hypot(c.x,c.y)>.69)g.pinned=true;
  }
  return cells.map(c=>{
    const g=groups.get(root(c.id));
    if(g.pinned||g.load<=g.hold*(mode==='C'?.68:1))return null;
    g.attached=g.load<=g.hold;
    g.start=.003+g.arrival*.054+.006*g.hold/g.load+Math.min(.017,g.area*.22);
    return g;
  });
}
