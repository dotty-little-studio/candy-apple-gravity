import {Vector3,Quaternion,Matrix4} from 'three/webgpu';

// A coarse convex hull is economical in flight but can leave two chipped
// edges interleaved at rest. Sample only their common footprint, once when
// the second shard comes to rest. Work on the drawn triangles, including
// the inside surface and the fracture faces. Units here are scene units.
const mm=38;
function imprint(c){
  const r=c.track.at(-1);
  if(c.print?.pose===r)return c.print;
  const g=c.part.geometry;
  const m=new Matrix4().makeRotationFromQuaternion(r.q.clone().normalize());
  m.setPosition(r.p).multiply(new Matrix4().makeTranslation(-c.center.x,-c.center.y,-c.center.z));
  const p=new Vector3(),lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate();
  const a=g.attributes.position,xyz=new Float32Array(3*a.count);
  for(let i=0;i<a.count;i++){
    p.fromBufferAttribute(a,i).applyMatrix4(m).toArray(xyz,i*3);
    lo.min(p);hi.max(p);
  }
  return c.print={pose:r,xyz,ix:g.index.array,lo,hi};
}
function envelope(mesh,x,z,dx,dz,n,m){
  const high=new Float32Array(n*m).fill(-Infinity),low=new Float32Array(n*m).fill(Infinity);
  const {xyz:p,ix}=mesh;
  for(let i=0;i<ix.length;i+=3){
    const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2];
    const x0=(p[a]-x)/dx,x1=(p[b]-x)/dx,x2=(p[c]-x)/dx;
    const left=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),right=Math.min(n-1,Math.floor(Math.max(x0,x1,x2)));
    if(left>right)continue;
    const z0=(p[a+2]-z)/dz,z1=(p[b+2]-z)/dz,z2=(p[c+2]-z)/dz;
    const near=Math.max(0,Math.ceil(Math.min(z0,z1,z2))),far=Math.min(m-1,Math.floor(Math.max(z0,z1,z2)));
    if(near>far)continue;
    const det=(x1-x0)*(z2-z0)-(x2-x0)*(z1-z0);
    if(Math.abs(det)<1e-10)continue;
    for(let j=near;j<=far;j++)for(let k=left;k<=right;k++){
      const s=((k-x0)*(z2-z0)-(j-z0)*(x2-x0))/det;
      const t=((j-z0)*(x1-x0)-(k-x0)*(z1-z0))/det;
      if(s<0||t<0||s+t>1)continue;
      const y=(1-s-t)*p[a+1]+s*p[b+1]+t*p[c+1],index=j*n+k;
      low[index]=Math.min(low[index],y);high[index]=Math.max(high[index],y);
    }
  }
  return {low,high};
}
function correct(a,b,frame,floor,support){
  const u=imprint(a),v=imprint(b);
  const lo=u.lo.clone().max(v.lo),hi=u.hi.clone().min(v.hi);
  if(lo.x>=hi.x||lo.z>=hi.z||lo.y>=hi.y)return;
  const w=hi.x-lo.x,h=hi.z-lo.z;
  const n=Math.min(80,Math.ceil(mm*w/.095)),m=Math.min(80,Math.ceil(mm*h/.095));
  if(n*m<8)return;
  const dx=w/n,dz=h/m,x=lo.x+.5*dx,z=lo.z+.5*dz;
  const A=envelope(u,x,z,dx,dz,n,m),B=envelope(v,x,z,dx,dz,n,m);
  let ab=Infinity,ba=Infinity,ia,ib;
  for(let i=0;i<n*m;i++){
    const da=A.low[i]-B.high[i],db=B.low[i]-A.high[i];
    if(da<ab){ab=da;ia=i;}
    if(db<ba){ba=db;ib=i;}
  }
  // Only correct a real intersection. Air under a bowed edge is legitimate.
  const gap=Math.max(ab,ba);
  if(gap>=-.018/mm||gap<-.9/mm)return;
  const top=ab>ba?a:b,upper=ab>ba?u:v,index=ab>ba?ia:ib;
  const r=upper.pose,target=new Vector3(x+dx*(index%n),0,z+dz*Math.floor(index/n));
  const axis=new Vector3(),p=r.p.clone(),q=r.q.clone().normalize();
  const pivot=new Vector3(),vertex=new Vector3(),up=new Vector3(0,1,0);
  let far=-Infinity;
  for(let k=0;k<upper.xyz.length;k+=3){
    vertex.fromArray(upper.xyz,k);
    if(vertex.y>upper.lo.y+.08/mm)continue;
    const score=vertex.distanceToSquared(target);
    if(score>far){far=score;pivot.copy(vertex);}
  }
  const span=axis.subVectors(target,pivot).setY(0).length(),lift=.023/mm-gap;
  if(span>.1){
    const angle=Math.min(.065,lift/span);
    const tilt=new Quaternion().setFromAxisAngle(axis.cross(up).normalize(),angle);
    p.sub(pivot).applyQuaternion(tilt).add(pivot);
    q.premultiply(tilt);
    p.y+=lift-span*Math.sin(angle);
  }else p.y+=lift;
  p.y=Math.max(p.y,floor-support(top,q));
  if(!top.seat||lift>top.seat.lift)top.seat={frame,from:r,p,q,lift,base:top===a?b:a};
}

// Keep the solver pose independent. Waking either side invalidates the
// correction. Every past pose remains immutable for seeks and slow replay.
export function seatPile(active,frame,hz,floor,support,allowNew){
  if(allowNew)for(const a of active){
    if(a.rest?.frame!==frame)continue;
    for(const b of active){
      if(!b.rest||a===b||b.rest.frame===frame&&a.slot>b.slot)continue;
      if(a.track.at(-1).p.distanceToSquared(b.track.at(-1).p)>(a.part.radius+b.part.radius)**2)continue;
      correct(a,b,frame,floor,support);
    }
  }
  for(const c of active){
    if(!c.seat)continue;
    const t=c.seat;
    if(!c.rest||!t.base.rest){c.seat=c.print=null;continue;}
    const x=Math.min(1,(frame-t.frame+1)/(.045*hz)),s=x*x*(3-2*x);
    const p=t.from.p.clone().lerp(t.p,s),q=t.from.q.clone().slerp(t.q,s).normalize();
    p.y=Math.max(p.y,floor-support(c,q));
    c.track[c.track.length-1]={p,q,near:t.from.near,stack:true};
    if(x===1)c.seat=c.print=null;
  }
}
