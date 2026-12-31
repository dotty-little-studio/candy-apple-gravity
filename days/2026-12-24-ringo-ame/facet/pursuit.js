import {Vector3 as V,MathUtils,WebGPUCoordinateSystem} from 'three/webgpu';

const {clamp,lerp,smoothstep}=MathUtils;
const focalPlane=18;
export const depthPerUnit=.148;

// Interpolate between the tabletop's orthographic projection and a
// perspective lens at the same apparent size. W varies with *actual* depth.
// The 18-unit focus plane stays at unit magnification.
export function setLens(camera,strength=0){
  // The top of the phone viewport looks along the stone at a shallow
  // angle. Keep its distant intersections inside the viewing volume.
  camera.far=strength>0?178:40;
  camera.updateProjectionMatrix();
  camera.depthSlope=depthPerUnit*strength;
  if(!strength)return;
  // Keep the near plane on the visible side of the virtual pupil.
  // The ordinary picking ray and WebGPU then agree even at full depth.
  const k=camera.depthSlope,n=Math.max(camera.near,focalPlane-.83/k),f=camera.far;
  const nearClip=camera.coordinateSystem===WebGPUCoordinateSystem?0:-1;
  const zn=nearClip*(1+k*(n-focalPlane)),zf=1+k*(f-focalPlane);
  const e=camera.projectionMatrix.elements;
  e[11]=-k;e[15]=1-k*focalPlane;
  e[10]=(zn-zf)/(f-n);e[14]=zn+n*e[10];
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// Project both ends of the picking ray through the same frustum as
// the sugar. A parallel picking ray would miss a moving edge on phones.
export function cast(caster,uv,camera){
  if(!camera.depthSlope){caster.setFromCamera(uv,camera);return;}
  const {origin,direction}=caster.ray;
  caster.camera=camera;
  origin.set(uv.x,uv.y,camera.coordinateSystem===WebGPUCoordinateSystem?0:-1).unproject(camera);
  direction.set(uv.x,uv.y,1).unproject(camera).sub(origin).normalize();
}

export function magnification(camera,z){
  return 1/Math.max(.06,1+(camera.depthSlope||0)*(camera.position.z-focalPlane-z));
}

// All camera samples depend on the physics tick, not a previous rendered
// frame. Replaying at another refresh rate or after seeking gives the
// same frame. A mid-flight gravity change has no instantaneous zoom.
export function freeWeight(changes,tick,hz){
  let initial=0,prev=0,from=0;
  for(const {tick:t,g} of changes){
    if(t>tick)break;
    initial=lerp(initial,prev,smoothstep((t-from)/hz,0,.33));
    prev=1-Math.sqrt(g);from=t;
  }
  return lerp(initial,prev,smoothstep((tick-from)/hz,0,.33));
}
export function floatingView(camera,seq,pose,fruit,tick,hz,baseZoom,u=freeWeight(seq.field.changes,tick,hz)){
  const path=seq.world.root;
  // Sample only unforced motion. The point just before a release can
  // belong to a very fast hand movement or even be on the table.
  const start=seq.lastRelease(tick,tick-.54*hz);
  function at(ago){
    const k=clamp(tick-ago*hz,start,path.length-1);
    const i=Math.floor(k),a=path[i]?.p??fruit.position;
    return a.clone().lerp(path[i+1]?.p??a,k-i);
  }
  // Retain the previous direction for a beat after a press. Taking
  // several ages of the same track avoids a kink as the hit leaves it.
  const lag=at(.12).sub(fruit.position).multiplyScalar(.56)
    .addScaledVector(at(.24).sub(fruit.position),.36)
    .addScaledVector(at(.36).sub(fruit.position),.18*u).clampLength(0,.29);
  const ahead=at(.12).sub(at(.45)).multiplyScalar(.53)
    .addScaledVector(at(.22).sub(at(.54)),.74).addScaledVector(at(.32).sub(at(.54)),.45)
    .clampLength(0,.42);
  // Delay the change of direction after an impulse, then look into the
  // space ahead. Keep gravity's rapid return within arm's reach.
  const centre=fruit.position.clone().add(lag).addScaledVector(ahead,u).applyQuaternion(pose.q);
  const origin=fruit.position.clone().applyQuaternion(pose.q);
  const shift=new V(),delta=new V();
  let open=0,sum=0,near=0;
  const groups=seq.history;
  // Don't chase every chip. Use up to two actual curved pieces per
  // strike. Fade their influence as they leave; dust cannot pull focus.
  if(u>0)for(let i=groups.length-1;i>=0;i--){
    const shot=groups[i];
    if(shot.epoch>tick)continue;
    if(tick-shot.epoch>4.8*hz)break;
    for(const item of shot.leaders??[]){
      const {chip,part,mesh}=item;
      const age=(tick-chip.frame)/hz;
      if(age<=0||age>4.1||!item.released)continue;
      delta.copy(chip.center).applyQuaternion(mesh.quaternion).add(mesh.position)
        .sub(fruit.position).applyQuaternion(pose.q);
      const distance=Math.hypot(delta.x,delta.y);
      // Screen-space pressure from the two largest plates. Ease out of
      // the pan before they cross the lens. Do not follow them off set.
      const z=delta.z;
      const farSide=1-smoothstep(z,3.2,5.1);
      const weight=smoothstep(age,.1,.72)*(1-smoothstep(age,1.56,4.1))*
        smoothstep(part.radius,.08,.235)*(1-smoothstep(distance,2.35,4.55))*farSide;
      const stretch=smoothstep(distance,.47,1.92);
      const close=smoothstep(z,1.28,3.64);
      near=Math.max(near,weight*close);
      open=Math.max(open,weight*stretch);
      sum+=weight;
      // As the main pane nears the viewer reserve a lane beside the
      // fruit, then release the composition as the pane passes the lens.
      const lane=smoothstep(z,1.83,2.95)*smoothstep(Math.abs(delta.x),.33,1.1)*
        smoothstep(part.radius,.26,.44);
      shift.x+=Math.sign(delta.x)*lane*weight*.46;
      delta.z=0;
      shift.addScaledVector(delta,weight*(.175+.16*stretch+.07*close));
    }
  }
  centre.addScaledVector(shift.multiplyScalar(1/Math.sqrt(1+sum*sum*.54)).clampLength(0,.69),u);
  // Leave the complete fruit inside the targeting area. Do not roll
  // the horizon with the skewer or point the lens at an escaping speck.
  const half=camera.right/baseZoom;
  centre.x=origin.x+clamp(centre.x-origin.x,-.29*half,.29*half);
  centre.y=origin.y+clamp(centre.y-origin.y,-.34,.54);
  camera.position.copy(centre);camera.position.z=origin.z+focalPlane;
  // A subject passing near the lens should grow faster than the fruit.
  // Leave the far-side silhouette large enough for the next press.
  camera.zoom=baseZoom*(1+u*(.026-.087*open+.071*near));
  return u;
}
