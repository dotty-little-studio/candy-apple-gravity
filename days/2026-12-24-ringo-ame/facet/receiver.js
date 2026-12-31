// Depth of the first illuminated peel in light coordinates, positive
// towards the window. Reproject a sparse subset of the original ② mesh,
// including the two wells. Camera motion is deliberately absent here.
import {Vector3 as V} from 'three/webgpu';

export const span=2.24;
const size=96,scale=size/span,mid=(size-1)/2;
const step=6,cols=Math.ceil(256/step)+1,rows=192/step+1;

export function receiver(geometry){
  const p=geometry.attributes.position;
  const xyz=new Float32Array(3*cols*rows),z=new Float32Array(size*size);
  const q=new V();
  function triangle(a,b,c){
    const x=xyz[a],y=xyz[a+1],h=xyz[a+2];
    const ux=xyz[b]-x,uy=xyz[b+1]-y,vx=xyz[c]-x,vy=xyz[c+1]-y;
    const det=ux*vy-uy*vx;
    if(Math.abs(det)<.0001)return;
    const lo=Math.max(0,Math.ceil(x+Math.min(0,ux,vx)));
    const hi=Math.min(size-1,Math.floor(x+Math.max(0,ux,vx)));
    const top=Math.max(0,Math.ceil(y+Math.min(0,uy,vy)));
    const end=Math.min(size-1,Math.floor(y+Math.max(0,uy,vy)));
    const dh=xyz[b+2]-h,eh=xyz[c+2]-h;
    for(let j=top;j<=end;j++)for(let i=lo;i<=hi;i++){
      const u=((i-x)*vy-(j-y)*vx)/det,v=((j-y)*ux-(i-x)*uy)/det;
      if(u<0||v<0||u+v>1)continue;
      const k=j*size+i;
      z[k]=Math.max(z[k],h+u*dh+v*eh);
    }
  }
  function update(rotation,{u,v,ray}){
    z.fill(-2);
    let k=0;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      q.fromBufferAttribute(p,j*step*257+Math.min(256,i*step)).applyQuaternion(rotation);
      xyz[k++]=mid+scale*q.dot(u);
      xyz[k++]=mid+scale*q.dot(v);
      xyz[k++]=-q.dot(ray);
    }
    for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
      const a=3*(j*cols+i),b=a+3*cols;
      triangle(a,a+3,b);triangle(b,a+3,b+3);
    }
  }
  function at(x,y){
    x=x*scale+mid;y=y*scale+mid;
    if(x<0||x>=size-1||y<0||y>=size-1)return -2;
    const i=x|0,j=y|0,k=i+j*size;
    const a=z[k],b=z[k+1],c=z[k+size],d=z[k+size+1];
    // At the silhouette do not interpolate missing depths through the fruit.
    if(Math.min(a,b,c,d)<-1.5)return z[Math.round(x)+size*Math.round(y)];
    return (a+(b-a)*(x-i))*(j+1-y)+(c+(d-c)*(x-i))*(y-j);
  }
  return {update,at};
}
