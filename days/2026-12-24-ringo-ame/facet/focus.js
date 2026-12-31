// Shallow focus for airborne candy. The already depth-tested glass writes
// a circle-of-confusion mask to the working target's alpha channel. Keep
// colour in linear light until the resolve has restored opaque alpha.
import * as T from 'three/webgpu';
import {positionGeometry,vec4,vec2,mix,smoothstep,uniform,screenUV,screenSize,viewportTexture} from 'three/tsl';

export function foreground(){
  const rect=uniform(new T.Vector4());
  const mesh=new T.Group(),quad=new T.PlaneGeometry(2,2);
  mesh.renderOrder=80;mesh.visible=false;
  // Two normalized profiles blend continuously as the plate approaches.
  // Keep the same integral at the silhouette: renormalizing just the
  // defocused neighbours makes a second bright outline outside the glass.
  const taps=Array.from({length:17},(_,j)=>j-8);
  function kernel(sigma){
    const a=taps.map(x=>Math.exp(-.5*(x/sigma)**2));
    const norm=a.reduce((p,q)=>p+q);
    return a.map(x=>x/norm);
  }
  const middle=kernel(1.15),front=kernel(3.86);
  for(const vertical of [false,true]){
    const lens=new T.NodeMaterial();
    lens.vertexNode=vec4(rect.xy.add(rect.zw.mul(positionGeometry.xy)),0,1);
    const frame=viewportTexture(screenUV);
    const center=frame.toVar();
    const here=center.a.oneMinus().clamp().toVar();
    const size=screenSize.x.min(screenSize.y).div(860).clamp(.65,2.2);
    const step=(vertical?vec2(0,1):vec2(1,0)).mul(size).div(screenSize);
    const color=mix(center.rgb,center.rgb.min(3.8),smoothstep(.08,.36,here)).toVar();
    let sum=color,spread=here;
    for(const [j,x] of taps.entries()){
      if(!x)continue;
      const uv=screenUV.add(step.mul(x));
      const other=frame.sample(uv.clamp(.0001,.9999)).toVar();
      const mask=other.a.oneMinus().clamp().toVar();
      const radius=here.max(mask).toVar();
      const k=mix(middle[j],front[j],smoothstep(.17,.97,radius)).mul(smoothstep(0,.44,radius));
      sum=sum.add(other.rgb.min(3.8).sub(color).mul(k));
      if(!vertical)spread=spread.max(mask.mul(Math.exp(-.5*(x/4.1)**2)));
    }
    lens.fragmentNode=vec4(sum.max(0),vertical?1:spread.oneMinus());
    lens.transparent=true;lens.blending=T.NoBlending;
    lens.depthWrite=false;lens.depthTest=false;
    const pass=new T.Mesh(quad,lens);
    pass.frustumCulled=false;pass.renderOrder=vertical?81:80;
    mesh.add(pass);
  }
  // Bound the extra work to the union of the visible near-fragment discs.
  function frameBounds(discs,camera,rig,on){
    mesh.visible=false;
    const k=camera.depthSlope;
    if(!k||!on)return;
    let x0=1,y0=1,x1=-1,y1=-1;
    const sx=camera.zoom/camera.right,sy=camera.zoom/camera.top;
    for(const d of discs){
      if(k*(d.c.z+rig.position.z-camera.position.z+18+d.extent)<.218)continue;
      const x=(d.c.x+rig.position.x-camera.position.x)*sx;
      const y=(d.c.y+rig.position.y-camera.position.y)*sy;
      const rx=2*d.r*sx+.032,ry=2*d.r*sy+.032;
      if(x+rx< -1||y+ry< -1||x-rx>1||y-ry>1)continue;
      x0=Math.min(x0,Math.max(-1,x-rx));x1=Math.max(x1,Math.min(1,x+rx));
      y0=Math.min(y0,Math.max(-1,y-ry));y1=Math.max(y1,Math.min(1,y+ry));
    }
    if(x1<=x0||y1<=y0)return;
    rect.value.set((x0+x1)*.5,(y0+y1)*.5,(x1-x0)*.5,(y1-y0)*.5);
    mesh.visible=true;
  }
  return {mesh,frameBounds};
}
