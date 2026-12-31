import {noise} from './sugar-noise.js';
import * as T from 'three/webgpu';
import {uniform,vec3,attribute,smoothstep,mix,positionLocal,normalWorld} from 'three/tsl';
import {half,radius} from './skewer.js';
import {lowestPoint} from './contact.js';
const V=T.Vector3;
export function woodenHandle(rig,fruit,stick,apple,shell){
  const x=stick.position.x;
  const freed=uniform(0),wear=uniform(0);
  // Keep the wood grain registered to the undeformed shaft.
  const g=new T.CapsuleGeometry(radius,2*half,10,32,24);
  stick.geometry.dispose();stick.geometry=g;
  const dst=g.attributes.position,norm=g.attributes.normal;
  const pos=dst.clone(),base=norm.clone();
  g.setAttribute('woodPosition',pos);
  const P=attribute('woodPosition','vec3');
  const grain=noise(P.mul(vec3(440,2,440))).mul(.085).add(noise(P.mul(vec3(890,6,890))).mul(.048));
  const light=normalWorld.dot(vec3(-.89,.26,.36)).mul(.5).add(.5);
  const wet=smoothstep(-.718,-.618,P.y.add(grain.mul(.16))).oneMinus();
  const bamboo=mix(vec3(.48,.24,.105),vec3(1.07,.928,.751),light).add(grain);
  stick.material.colorNode=bamboo.mul(mix(vec3(1),vec3(.58,.29,.13),wet));
  // The exposed puncture is shaded only inside the original stem dimple.
  const local=positionLocal;
  const d=local.xz.length().add(noise(local.mul(178)).mul(.0034));
  const rim=smoothstep(.029,.052,d).oneMinus();
  const mouth=smoothstep(.022,.037,d).oneMinus();
  const top=smoothstep(.48,.53,local.y);
  for(const mesh of [apple,shell]){
    const stain=top.mul(rim.mul(wear).mul(.52).add(mouth.mul(freed).mul(.81))).clamp();
    mesh.material.colorNode=mix(mesh.material.colorNode,vec3(.039,.008,.003),stain);
  }
  // Motion of the first elastic mode in the chord's frame. The centreline
  // and both normals rotate together. The ends stay on the collision caps.
  const axis=new V(),point=new V(),n=new V(),up=new V(0,1,0),turn=new T.Quaternion();
  let bx=0,bz=0;
  const curve=y=>{const t=T.MathUtils.clamp((y/half+1)*.5,0,1);return -4*t*(1-t);};
  stick.userData.centerline=(y,mid)=>new V(curve(y)*(mid?-mid.x:bx),y,curve(y)*(mid?-mid.z:bz));
  function bend(v){
    const dx=v.x*.435,dz=v.z*.435;
    if(dx===bx&&dz===bz)return;
    bx=dx;bz=dz;
    let row;
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i),u=T.MathUtils.clamp(y,-half,half);
      if(row!==u){
        const slope=2*u/(half*half);
        turn.setFromUnitVectors(up,axis.set(slope*dx,1,slope*dz).normalize());
        row=u;
      }
      point.set(pos.getX(i),y-u,pos.getZ(i)).applyQuaternion(turn);
      n.fromBufferAttribute(base,i).applyQuaternion(turn);
      dst.setXYZ(i,point.x+curve(u)*dx,point.y+u,point.z+curve(u)*dz);
      norm.setXYZ(i,n.x,n.y,n.z);
    }
    dst.needsUpdate=norm.needsUpdate=true;
    g.computeBoundingSphere();
  }
  let state;
  function set(s,plane=-Infinity){
    const loose=s.freed>=0;
    if(stick.parent!==(loose?rig:fruit))(loose?rig:fruit).add(stick);
    state=s;stick.userData.free=loose;freed.value=+loose;wear.value=s.wear;
    stick.position.copy(s.p);stick.quaternion.copy(s.q);
    bend(s.flex);
    if(loose&&Number.isFinite(plane)){
      stick.updateMatrix();
      stick.position.y+=Math.max(0,plane-lowestPoint(g,stick.matrix));
    }
  }
  const mat=new T.Matrix4();
  function endpoints(){
    stick.updateMatrix();fruit.updateMatrix();
    mat.copy(stick.matrix);
    if(stick.parent===fruit)mat.premultiply(fruit.matrix);
    return [-half,half].map(y=>new V(0,y,0).applyMatrix4(mat));
  }
  function report(level){
    const [a,b]=endpoints();
    const low=lowestPoint(g,mat);
    return {free:state.freed>=0,freed:state.freed,wear:state.wear,slipMM:state.slip*38,bendMM:Math.hypot(bx,bz)*38,
      bow:[bx,bz],tip:b.toArray(),base:a.toArray(),gapMM:Number.isFinite(level)?(low-level)*38:null};
  }
  function frame(camera,pose,loc,zoom,slope,age){
    const origin=loc.clone().sub(pose.p);
    const room=stick.position.clone().applyQuaternion(pose.q);
    const fade=T.MathUtils.smoothstep(age,0,.26)*(1-T.MathUtils.smoothstep(room.distanceTo(origin),4.6,7.4));
    if(!fade)return;
    // Fit the whole rod. Looking only at its midpoint can leave too
    // little of the handle on the phone screen to pick it back up.
    let l=-1.09,r=1.09,t=1.12,b=-1.12;
    for(const end of endpoints()){
      const d=end.applyQuaternion(pose.q).sub(origin);
      const w=Math.max(.34,1-slope*d.z);
      l=Math.min(l,(d.x-.15)/w);r=Math.max(r,(d.x+.15)/w);
      b=Math.min(b,(d.y-.15)/w);t=Math.max(t,(d.y+.15)/w);
    }
    const target=origin.clone().add(new V((l+r)*.5,(t+b)*.5-.09,18));
    camera.position.lerp(target,fade);
    camera.zoom=T.MathUtils.lerp(camera.zoom,Math.min(zoom,.90*camera.top*1.48/(t-b),camera.right*1.72/(r-l)),fade);
  }
  return {set,report,endpoints,frame,x,get free(){return !!freed.value;},get state(){return state;}};
}
