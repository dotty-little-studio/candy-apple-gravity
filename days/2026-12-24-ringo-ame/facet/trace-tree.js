// A strike used to be charged six texels per triangle and two per node
// of a median tree with at most five triangles per leaf. The end-of-peel
// threshold must not depend on how the renderer now packs the same faces.
export function fractureCost(n){
  let level=1;
  while(n>10*level)level*=2;
  const leaves=level+Math.max(0,Math.min(level,n-5*level));
  return 6*n+2*(2*leaves-1);
}

const bins=6,depthLimit=24;

// A direction bound for one subtree. Enclose its geometric face normals
// in a ball. The furthest possible projection onto a unit ray is the dot
// product with the centre plus the radius. Store both in an unused word
// of the box so the shader needs no additional fetches.
function normalBound(x0,y0,z0,x1,y1,z1){
  const dx=x1-x0,dy=y1-y0,dz=z1-z0;
  // Cover rounding of the three signed bytes plus floating point error.
  // A w byte of 2..126 keeps the packed float finite and normal. A zero
  // centre and positive radius admit every direction for broad nodes.
  const radius=Math.ceil(63.5*Math.sqrt(dx*dx+dy*dy+dz*dz))+2;
  if(radius>=126)return 0x7e000000;
  return (Math.round(63.5*(x0+x1))&255)|((Math.round(63.5*(y0+y1))&255)<<8)|
    ((Math.round(63.5*(z0+z1))&255)<<16)|(radius<<24);
}

// Scratch is shared by all plates built for a single strike. Bin centroids
// on each axis, then minimise the surface area times the number of faces
// on each side. This keeps long, narrow cut walls out of broad skin boxes.
export function treeWriter(data,addressOf){
  const buckets=new Float64Array(bins*7),cost=new Float64Array(bins);
  const words=new Uint32Array(data.buffer,data.byteOffset,data.length);
  let order=new Uint32Array(0),mid,lo,hi,face;
  let aligned=new Float32Array(0);
  function partition(start,end,depth){
    let score=Infinity,axis=-1,splitAt=0;
    for(let d=0;d<3;d++){
      let base=Infinity,limit=-Infinity;
      for(let k=start;k<end;k++){
        const c=mid[order[k]+d];
        base=Math.min(c,base);limit=Math.max(c,limit);
      }
      if(limit<=base)continue;
      const step=bins/(limit-base);
      for(let i=0;i<buckets.length;i+=7){
        buckets.fill(Infinity,i,i+3);buckets.fill(-Infinity,i+3,i+6);buckets[i+6]=0;
      }
      for(let k=start;k<end;k++){
        const j=order[k],o=Math.min(bins-1,Math.floor((mid[j+d]-base)*step))*7;
        for(let m=0;m<3;m++){
          buckets[o+m]=Math.min(buckets[o+m],lo[j+m]);
          buckets[o+3+m]=Math.max(buckets[o+3+m],hi[j+m]);
        }
        buckets[o+6]++;
      }
      for(const dir of [1,-1]){
        let x=Infinity,y=Infinity,z=Infinity,u=-Infinity,v=-Infinity,w=-Infinity,n=0;
        for(let i=dir>0?0:bins-1;i>=0&&i<bins;i+=dir){
          const t=i*7;
          x=Math.min(x,buckets[t]);y=Math.min(y,buckets[t+1]);z=Math.min(z,buckets[t+2]);
          u=Math.max(u,buckets[t+3]);v=Math.max(v,buckets[t+4]);w=Math.max(w,buckets[t+5]);
          n+=buckets[t+6];
          const a=n*((u-x)*(v-y)+(v-y)*(w-z)+(w-z)*(u-x));
          if(dir>0)cost[i]=a;
          else if(i>0&&n>0&&n<end-start&&a+cost[i-1]<score){
            score=a+cost[i-1];axis=d;splitAt=base+i/step;
          }
        }
      }
    }
    let pivot=start;
    if(axis!==-1)for(let k=start;k<end;k++)if(mid[order[k]+axis]<splitAt){
      const j=order[k];order[k]=order[pivot];order[pivot++]=j;
    }
    // Each child can hold two triangles per remaining leaf. Bound the
    // traversal stack even for coincident tips or very lopsided slivers.
    if(pivot===start||pivot===end||Math.max(pivot-start,end-pivot)>2**(depthLimit-depth))
      return (start+end)>>>1;
    return pivot;
  }

  function put(at,x,y,z,w=0){
    const i=4*addressOf(at);
    data[i]=x;data[i+1]=y;data[i+2]=z;data[i+3]=w;
  }
  return function write(g,root){
    const p=g.attributes.position.array,n=g.attributes.normal.array,ix=g.index.array,len=ix.length/3;
    // Orient only the search boxes along this piece of the apple. The
    // vertices, face tests and interpolated normals stay in their original
    // coordinate system. Store the two axes in the unused root bounds.
    let nx=0,ny=0,nz=0;
    for(let j=0;j<p.length;j+=3){nx+=p[j];ny+=p[j+1];nz+=p[j+2];}
    const length=Math.hypot(nx,ny,nz);
    if(length){nx/=length;ny/=length;nz/=length;}else nz=1;
    const horizontal=Math.hypot(nx,nz);
    const tx=horizontal?nz/horizontal:1,tz=horizontal?-nx/horizontal:0;
    const bx=ny*tz,by=nz*tx-nx*tz,bz=-ny*tx;
    if(aligned.length<p.length)aligned=new Float32Array(p.length);
    for(let j=0;j<p.length;j+=3){
      const x=p[j],y=p[j+1],z=p[j+2];
      aligned[j]=tx*x+tz*z;
      aligned[j+1]=bx*x+by*y+bz*z;
      aligned[j+2]=nx*x+ny*y+nz*z;
    }
    if(order.length<len){
      order=new Uint32Array(len);mid=new Float64Array(len*3);
      lo=new Float32Array(len*3);hi=new Float32Array(len*3);face=new Float32Array(len*3);
    }
    for(let k=0;k<len;k++){
      const j=k*3,a=3*ix[j],b=3*ix[j+1],c=3*ix[j+2];
      order[k]=j;
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
      const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
      const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
      const area2=x*x+y*y+z*z;
      // Never reject a nearly degenerate face based on its orientation.
      const scale=area2>1e-8*(ux*ux+uy*uy+uz*uz)*(vx*vx+vy*vy+vz*vz)?1/Math.sqrt(area2):0;
      face[j]=x*scale;face[j+1]=y*scale;face[j+2]=z*scale;
      for(let d=0;d<3;d++){
        mid[j+d]=aligned[a+d]+aligned[b+d]+aligned[c+d];
        lo[j+d]=Math.min(aligned[a+d],aligned[b+d],aligned[c+d]);
        hi[j+d]=Math.max(aligned[a+d],aligned[b+d],aligned[c+d]);
      }
    }
    const front=g.groups[0].count/3,both=front+(g.groups[1]?.count??0)/3;
    let cursor=root+2;
    function box(start,end,at,depth){
      let x=Infinity,y=Infinity,z=Infinity,u=-Infinity,v=-Infinity,w=-Infinity;
      let x0=1,y0=1,z0=1,x1=-1,y1=-1,z1=-1;
      for(let k=start;k<end;k++){
        const j=order[k];
        x0=Math.min(x0,face[j]);y0=Math.min(y0,face[j+1]);z0=Math.min(z0,face[j+2]);
        x1=Math.max(x1,face[j]);y1=Math.max(y1,face[j+1]);z1=Math.max(z1,face[j+2]);
        x=Math.min(x,lo[j]);y=Math.min(y,lo[j+1]);z=Math.min(z,lo[j+2]);
        u=Math.max(u,hi[j]);v=Math.max(v,hi[j+1]);w=Math.max(w,hi[j+2]);
      }
      // All addresses are even. Store address/2 and two count bits in
      // one exactly representable float across the entire 2048² atlas.
      const pad=.000003,count=end-start;
      put(at,x-pad,y-pad,z-pad);
      words[4*addressOf(at)+3]=normalBound(x0,y0,z0,x1,y1,z1);
      put(at+1,u+pad,v+pad,w+pad,cursor*2+(count<=2?count:0));
      if(count<=2){
        for(let k=start;k<end;k++){
          const j=order[k],a=3*ix[j],b=3*ix[j+1],c=3*ix[j+2];
          put(cursor++,p[a],p[a+1],p[a+2]);
          put(cursor++,p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]);
          put(cursor++,p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]);
          put(cursor++,n[a],n[a+1],n[a+2]);put(cursor++,n[b],n[b+1],n[b+2]);put(cursor++,n[c],n[c+1],n[c+2]);
        }
      }else{
        // Keep outer face, inner face and fracture walls separate before
        // spatial splitting, so a ray can reject an entire opposing sheet.
        const pivot=depth===0&&front>0&&front<len?front:
          depth===1&&start===front&&both>front&&both<end?both:partition(start,end,depth);
        const children=cursor;
        cursor+=4;
        box(start,pivot,children,depth+1);box(pivot,end,children+2,depth+1);
      }
    }
    box(0,len,root,0);
    if(cursor>data.length/4)throw Error('Candy trace atlas overflow');
    put(root,tx,0,tz,cursor);
    put(root+1,nx,ny,nz,data[4*addressOf(root+1)+3]);
    return cursor;
  };
}
