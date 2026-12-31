import * as T from 'three/webgpu';
import {vec2, float, texture3D, smoothstep, exp, normalize, modelWorldMatrix} from 'three/tsl';

// One air sphere per occupied cell. A margin keeps the entire sphere
// in its cell so midpoint tests do not need the 26 adjacent records.
const span=2.4, count=48, cell=span/count;
export function airCells(random){
  const data=new Uint8Array(count**3*4);
  for(let i=0;i<data.length;i+=4){
    const low=Math.floor(i/4/count)%count<8;
    if(random()>(low ? .125 : .095))continue;
    const r=(.003+random()**3*(low ? .011 : .009))/cell;
    const pad=Math.max(.165,r+.025);
    for(let c=0;c<3;c++)data[i+c]=Math.round(255*(pad+random()*(1-2*pad)));
    data[i+3]=Math.round(255*r);
  }
  const grid=new T.Data3DTexture(data,count,count,count);
  grid.format=T.RGBAFormat;
  grid.minFilter=grid.magFilter=T.NearestFilter;
  grid.needsUpdate=true;
  return grid;
}

export function airResponse(grid,p,ray,travel,light){
  const dark=float(0).toVar(),glint=float(0).toVar();
  const start=p.div(cell).add(count/2).toVar();
  // Query along the refracted segment, then solve the ray/sphere
  // closest approach analytically. Never sum repeated hits.
  for(let i=0;i<10;i++){
    const q=start.add(ray.mul((i+.5)*.32)).toVar();
    const record=texture3D(grid,q.div(count)).level(0).toVar();
    const delta=q.floor().add(record.xyz).sub(start).toVar();
    const t=delta.dot(ray).toVar();
    const radius=record.w.max(.001);
    const lateral=ray.mul(t).sub(delta).div(radius).toVar();
    const d=lateral.length().toVar();
    const inside=smoothstep(.015,.05,record.w).mul(smoothstep(0,.035,t.sub(radius)))
      .mul(smoothstep(0,.035,travel.div(cell).sub(t).sub(radius)))
      .mul(smoothstep(.77,1.13,d).oneMinus()).toVar();
    const normal=normalize(lateral.sub(ray.mul(d.pow2().oneMinus().max(.0001).sqrt())))
      .transformDirection(modelWorldMatrix);
    const rim=smoothstep(.32,.83,d);
    const atten=exp(t.mul(-.22));
    dark.assign(dark.max(inside.mul(rim.mul(.55).add(.2)).mul(atten)));
    const half=normalize(light.sub(ray.transformDirection(modelWorldMatrix)));
    glint.assign(glint.max(normal.dot(half).max(0).pow(17).add(rim.mul(.115)).mul(inside).mul(atten)));
  }
  return vec2(dark,glint);
}
