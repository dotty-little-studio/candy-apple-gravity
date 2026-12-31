import {Vector2,MathUtils} from 'three/webgpu';
import {mulberry32} from '../../../shared/random.js';
import {arc} from './cut.js';
const {clamp}=MathUtils;

// Seconds along the bonded shell. A fast front runs down one side of
// the score first. Cross cuts and the back of the hinge lag behind.
export function arrival(patch,v,type){
  const d=v.p.distanceTo(patch.p);
  const ahead=v.p.dot(patch.u)-patch.p.dot(patch.u);
  const lag=type==='support'?.019:type==='branch'?.011:0;
  if(patch.meridian){
    const {x,front}=patch.field(v);
    const uphill=x*patch.meridian<0;
    const travel=Math.hypot(x,front)*(uphill?.048:.029)*clamp((v.depth/patch.depth)**.22,.8,1.16);
    return patch.begin-.006+travel+lag;
  }
  if(!patch.press)return patch.begin-.011+Math.max(0,d-.015)*.121-ahead*.029+lag;
  const drag=clamp(v.depth/patch.depth,.62,1.58);
  const speed=clamp(1.22-.17*patch.energy,.83,1.16);
  const travel=Math.max(0,d-.015)*.121*speed*(.76+.24*drag);
  const lead=clamp(ahead,-d,d)*(.019+.038*patch.flick);
  return patch.begin-.011+Math.max(0,travel-lead)+lag*(1+.29*patch.flick);
}

// A transverse tear can be closer to the finger in the middle than at
// either end. Start where it meets the advancing lip, then walk its
// actual vertices so a disconnected bright line cannot appear first.
export function routeTears(mesh,seams,patch){
  if(!patch?.press)return;
  const cuts=seams.filter(s=>s.patch===patch&&s.swing);
  if(!cuts.length)return;
  const links=new Map(),at=new Map(),queue=[];
  function connect(i,j,cost){
    if(!links.has(i))links.set(i,[]);
    links.get(i).push({j,cost});
  }
  function visit(i,t){
    if(!links.has(i)||t>=(at.get(i)??Infinity))return;
    at.set(i,t);queue.push(i);
  }
  for(const {a,b} of cuts){
    const p=mesh.nodes.get(a),q=mesh.nodes.get(b);
    const cost=p.p.distanceTo(q.p)*(.147-.026*patch.flick)*clamp((p.depth+q.depth)/2,.76,1.25);
    connect(a,b,cost);connect(b,a,cost);
  }
  for(const s of seams)if(s.patch===patch&&(s.type==='main'||s.type==='crush')){
    visit(s.a,s.begin+.004);visit(s.b,s.until+.004);
  }
  for(let k=0;k<queue.length;k++){
    const i=queue[k];
    for(const {j,cost} of links.get(i))visit(j,at.get(i)+cost);
  }
  for(const s of cuts)if(at.has(s.a)){
    s.begin=at.get(s.a);s.until=at.get(s.b);
  }
}

// Hairlines are shallow scores, not separate rigid bodies. Sample the
// original two triangles in a UV quad, including its exact diagonal.
export function surface(nodes,x,y){
  const col=((x*128/Math.PI+74)%256+256)%256,row=85-y/.017;
  const i=Math.floor(col),j=Math.floor(row),k=j*257+i,u=col-i,v=row-j;
  const e=i===255?k-255:k+1;
  const a=nodes.get(k),b=nodes.get(e),c=nodes.get(k+257),d=nodes.get(e+257);
  if(!a||!b||!c||!d)return;
  function get(name){
    return u>v?a[name].clone().multiplyScalar(1-u).addScaledVector(b[name],u-v).addScaledVector(d[name],v):
      a[name].clone().multiplyScalar(1-v).addScaledVector(c[name],v-u).addScaledVector(d[name],u);
  }
  const depth=u>v?a.depth*(1-u)+b.depth*(u-v)+d.depth*v:
    a.depth*(1-v)+c.depth*(v-u)+d.depth*u;
  return {x,y,p:get('p'),n:get('n').normalize(),depth};
}
function crossing(a,b,c,d){
  const uy=b.y-a.y,wy=c.y-a.y,vy=d.y-c.y;
  if((wy<0&&wy+vy<0&&wy<uy&&wy+vy<uy)||(wy>0&&wy+vy>0&&wy>uy&&wy+vy>uy))return 1;
  const ux=arc(b.x-a.x),vx=arc(d.x-c.x);
  const wx=arc(c.x-a.x),det=ux*vy-uy*vx;
  if(Math.abs(det)<1e-11)return 1;
  const t=(wx*vy-wy*vx)/det,k=(wx*uy-wy*ux)/det;
  return t>.0001&&t<1&&k>=0&&k<=1?t:1;
}
function outside(mesh,edge){
  // Base triangle edges wind counterclockwise in the chart.
  const a=mesh.nodes.get(edge.a),b=mesh.nodes.get(edge.b);
  return new Vector2(a.y-b.y,arc(b.x-a.x)).normalize();
}
// Project the travelling finger into the local chart, including the
// unequal horizontal/vertical scale around the apple's shoulders.
function guide(nodes,start,dir,axis,strength){
  const x=surface(nodes,start.x+.006,start.y),y=surface(nodes,start.x,start.y+.006);
  if(!x||!y)return;
  const dx=x.p.sub(start.p),dy=y.p.sub(start.p),xy=dx.dot(dy);
  const along=new Vector2(axis.dot(dx)*dy.lengthSq()-axis.dot(dy)*xy,
    axis.dot(dy)*dx.lengthSq()-axis.dot(dx)*xy).normalize();
  const normal=dir.dot(along);
  if(normal<.18)along.addScaledVector(dir,.18-normal).normalize();
  dir.lerp(along,strength).normalize();
}
// Broad phase for hairline/old crack crossings. A stroke is shorter
// than one latitude band. Preserve the exact crossing test at the seam.
function lines(segments){
  const bands=new Map();
  const bin=y=>Math.floor(y*32);
  function insert(a,b){
    const pair=[a,b];
    for(let i=bin(Math.min(a.y,b.y));i<=bin(Math.max(a.y,b.y));i++){
      if(!bands.has(i))bands.set(i,[]);
      bands.get(i).push(pair);
    }
  }
  for(const [a,b] of segments)insert(a,b);
  return {insert,
    near:p=>bands.get(bin(p.y))??[],
    first(a,b){
      let t=1;
      for(let i=bin(Math.min(a.y,b.y));i<=bin(Math.max(a.y,b.y));i++){
        const list=bands.get(i);
        if(!list)continue;
        for(const [c,d] of list){
          if(Math.abs(arc(c.x-a.x))>.06)continue;
          t=Math.min(t,crossing(a,b,c,d));
        }
      }
      return t;
    }};
}
function grow(mesh,patch,rim,prior){
  const random=mulberry32(patch.seed+97),runs=[];
  const candidates=rim.filter(e=>mesh.cells[e.other].patch===patch);
  if(!candidates.length)return runs;
  const sweep=patch.flick??0,load=clamp(((patch.energy??1)-.52)/1.32,0,1);
  function trace(root,dir,energy,minor=false,source=arrival(patch,root,'main')-patch.begin+.004){
    const run=[];
    let a=root,travel=0,clock=source;
    const bend=(random()-.5)*.16;
    while(energy>0&&travel<.5){
      // Brittle scores travel in short, almost straight stretches before
      // a change of direction. Don't give every tip the same curvature.
      const turn=random()-.5;
      const rough=1-.47*sweep+.25*clamp(a.depth-patch.depth,-.45,.65);
      dir.rotateAround({x:0,y:0},patch.press?rough*(bend*.42+turn*(Math.abs(turn)>.38?1.04:.26)):bend+turn*.46);
      const len=.011+random()*.011;
      let b=surface(mesh.nodes,a.x+dir.x*len,a.y+dir.y*len);
      if(!b)break;
      const stop=prior.first(a,b);
      if(stop<1)b=surface(mesh.nodes,a.x+(b.x-a.x)*stop,a.y+(b.y-a.y)*stop);
      if(!b)break;
      const onset=clock;
      clock+=len*stop*(patch.press?(.177-.057*load)*(minor?1.32:1)*clamp(b.depth**.32,.77,1.32):.148);
      travel+=len*stop;energy-=len*stop*clamp(b.depth,.55,1.65);
      run.push({a,b,travel,minor,onset,tip:clock,stopped:stop<1,taper:clamp((energy+.012)/.115,.05,1)});
      if(stop<1)break;
      a=b;
    }
    runs.push(run);
    for(const s of run)prior.insert(s.a,s.b);
    if(!minor&&run.length>7&&(!patch.press||random()<.24+.59*load)){
      const i=Math.floor(run.length*(.24+.37*random()));
      const {a,b}=run[i],fork=new Vector2(b.x-a.x,b.y-a.y).normalize();
      trace(b,fork.rotateAround({x:0,y:0},(random()<.5?-1:1)*(.41+random()*.59)),.047+random()*.087,true,run[i].tip+.003);
    }
  }
  // One longer run and a few shorter ones. Unequal spacing follows the
  // actual front, so a nearby hole can completely arrest a side run.
  const pattern=mulberry32(patch.seed+4401);
  const dominant=sweep>.19||pattern()>.5?1:-1;
  const roots=[];
  if(patch.press){
    const reach=clamp(1/patch.depth**.42,.70,1.32);
    roots.push([dominant*(.42+.35*pattern()+.12*sweep),
      (.16+.17*load+.09*sweep+.095*pattern())*reach]);
    if(!patch.connected){
      const count=Math.floor(.21+load*2.62-.91*sweep+pattern());
      for(let i=0;i<count;i++){
        const t=i===0?-.84+.76*pattern():i===1?-.13+.38*pattern():.23+.21*pattern();
        roots.push([dominant*t,(.054+.12*pattern()+.04*load)*reach]);
      }
    }
  }else roots.push([-.72],[.03],[.62]);
  const used=[];
  for(const [t,energy] of roots){
    const goal=t+.2*(random()-.5);
    let chosen,best=Infinity;
    for(const e of candidates){
      const a=mesh.nodes.get(e.a),f=patch.field(a);
      if(used.some(q=>q.distanceToSquared(a.p)<.0056))continue;
      const d=Math.abs(f.t-goal)+Math.abs(f.front)*6;
      if(d<best){chosen=e;best=d;}
    }
    if(best>.49)continue;
    const a=mesh.nodes.get(chosen.a),b=mesh.nodes.get(chosen.b);
    const start=surface(mesh.nodes,a.x+arc(b.x-a.x)/2,(a.y+b.y)/2);
    if(!start)continue;
    used.push(start.p);
    const dir=outside(mesh,chosen);
    const forward=sweep>0&&t>.35;
    if(forward)guide(mesh.nodes,start,dir,patch.u,.89*Math.sqrt(sweep));
    dir.rotateAround({x:0,y:0},(random()-.5)*(forward?.42:1.88));
    trace(start,dir,energy??.13+random()*.22);
  }
  return runs;
}
export function scores(mesh,patches,edges,formed,seams){
  const rim=[...edges.values()].filter(e=>e.id===0&&e.other!==undefined);
  const boundary=rim.map(e=>[mesh.nodes.get(e.a),mesh.nodes.get(e.b)]);
  if(formed){
    const old=patches.flatMap(p=>(p.runs||[]).flatMap(r=>r.map(s=>[s.a,s.b])));
    formed.runs=grow(mesh,formed,rim,lines([...boundary,...old]));
  }
  const boundaries=lines(boundary);
  for(const patch of patches)for(const run of patch.runs||[]){
    if(!run.length)continue;
    const start=run[0].a;
    if(!run[0].minor&&!boundaries.near(start).some(([a,b])=>{
      if(Math.abs(start.y-a.y)>.018)return false;
      return Math.abs(Math.hypot(arc(start.x-a.x),start.y-a.y)+Math.hypot(arc(start.x-b.x),start.y-b.y)
        -Math.hypot(arc(a.x-b.x),a.y-b.y))<1e-6;
    }))continue;
    for(const {a,b,travel,minor,taper,onset,tip} of run){
      if(patch!==formed&&boundaries.first(a,b)<1)break;
      const gain=x=>clamp((x-(minor?.66:.27)-travel*2.23)*3,0,1);
      if(!gain(patch.load))break;
      const origin=patch.begin-patch.age;
      seams.push({p:a,q:b,type:minor?'micro':'tip',stress:gain(patch.load)*taper,scoreOwner:patch,
        was:patch.press?0:gain(patch.old),begin:patch.press?origin+onset:patch.begin+.014+travel*.13,
        until:patch.press?origin+tip:undefined,end:8});
    }
  }
}
