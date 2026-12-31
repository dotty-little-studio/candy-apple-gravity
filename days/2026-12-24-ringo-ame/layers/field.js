import * as T from 'three/webgpu';

// Store the nearest tangent plane of the densely sampled mesh in a narrow
// band. RGB is its normal, A is signed distance, in object coordinates.
export const extent=2.4, band=.2;
export function distanceVolume(geometry){
  const size=128, stride=size*size, scale=size/extent;
  const data=new Uint8Array(size**3*4);
  const best=new Float32Array(size**3).fill(Infinity);
  const p=geometry.attributes.position.array,n=geometry.attributes.normal.array;
  const pack=x=>Math.round(127.5*(1+Math.max(-1,Math.min(1,x))));
  for(let i=0;i<p.length;i+=3){
    const x=p[i]*scale+63.5,y=p[i+1]*scale+63.5,z=p[i+2]*scale+63.5;
    const a=n[i],b=n[i+1],c=n[i+2];
    const red=pack(a),green=pack(b),blue=pack(c);
    for(let j=-11;j<=11;j++){
      const u=Math.round(x+a*j),v=Math.round(y+b*j),w=Math.round(z+c*j);
      for(let k=w-1;k<=w+1;k++)for(let l=v-1;l<=v+1;l++)for(let m=u-1;m<=u+1;m++){
        if(k<0||l<0||m<0||k>=size||l>=size||m>=size)continue;
        const index=k*stride+l*size+m;
        const dx=m-x,dy=l-y,dz=k-z;
        const d=dx*dx+dy*dy+dz*dz;
        if(d>=best[index])continue;
        best[index]=d;
        const o=index*4;
        data[o]=red;data[o+1]=green;data[o+2]=blue;
        data[o+3]=pack((a*dx+b*dy+c*dz)/(band*scale));
      }
    }
  }
  const volume=new T.Data3DTexture(data,size,size,size);
  volume.format=T.RGBAFormat;
  volume.minFilter=volume.magFilter=T.LinearFilter;
  volume.needsUpdate=true;
  return volume;
}
