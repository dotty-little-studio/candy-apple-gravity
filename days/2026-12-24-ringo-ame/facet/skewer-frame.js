import {Vector3,Quaternion,MathUtils} from 'three/webgpu';
import {half,radius} from './skewer.js';
import {depthPerUnit} from './pursuit.js';

const {clamp,lerp,smoothstep}=MathUtils;
const fruitRadius=1.08; // Includes the coat and the lip of the flat foot.

// Smooth positive part. Anticipate a crossing, with zero slope at the
// start of the pan and full correction by the far side of the shoulder.
function pressure(x,band){
  if(x<=-band)return 0;
  if(x>=band)return x;
  return (x+band)**2/(4*band);
}

function pan(d,reach,band){
  return pressure(d-reach,band)-pressure(-d-reach,band);
}

// Retain a little of the outgoing pan, never delay the approach to an edge.
function trailing(current,prior){
  return Math.sign(prior)*Math.max(0,Math.abs(prior)-Math.abs(current));
}

function aim(eye,centre,tip,room,reach){
  return clamp(eye,Math.max(centre-room,tip-reach),Math.min(centre+room,tip+reach));
}

// A deterministic sample of the attached handle. This runs after the shot
// and pickup lock, before projection and picking. A seek has no frame history.
export function skewerFrame(camera,rig,fruit,stick,hz){
  const centre=new Vector3(),local=new Vector3(),tip=new Vector3();
  const past=new Vector3(),rotation=new Quaternion();
  return function frame(lens,lock,root,tick){
    local.set(0,half,0).applyQuaternion(stick.quaternion).add(stick.position);
    tip.copy(local).applyQuaternion(fruit.quaternion);
    const reach=Math.hypot(tip.x,tip.z);
    if(reach<=.35)return;
    const tilt=smoothstep(reach,.75,1.48);
    centre.copy(fruit.position).applyQuaternion(rig.quaternion).add(rig.position);
    tip.applyQuaternion(rig.quaternion).add(centre);
    const eye=camera.position,slope=lens*depthPerUnit;
    // Use the near side of each bound in the same depth projection as
    // setLens. Bounds are in world coordinates, independent of pixel ratio.
    const fruitW=Math.max(.06,1+slope*(eye.z-18-centre.z-fruitRadius));
    const tipW=Math.max(.06,1+slope*(eye.z-18-tip.z-radius));
    const unit=Math.min(camera.right,camera.top);
    // A flying plate can pan the view past a partly upright stick as the
    // lens closes. Let the projected cap claim its margin before it clips.
    const scale=camera.zoom/tipW;
    const room=Math.min(camera.right-(Math.abs(tip.x-eye.x)+radius)*scale,
      camera.top-(Math.abs(tip.y-eye.y)+radius)*scale);
    const side=Math.max(tilt,smoothstep(reach,.35,.75)*(1-smoothstep(room/unit,.09,.21)));
    if(!side)return;
    const w=camera.right-.09*unit,h=camera.top-.09*unit;
    const span=(d)=>Math.max(fruitRadius/fruitW,(Math.abs(d)+fruitRadius+radius)/(fruitW+tipW));
    const limit=Math.min(w/span(tip.x-centre.x),h/span(tip.y-centre.y));
    // Leave the existing zoom alone whenever a pan can fit both subjects.
    // During capture the lock already contains the pickup composition.
    const free=1-lock;
    const zoom=camera.zoom-pressure(camera.zoom-limit,limit*.016*free);
    const band=.30*unit/zoom*free;
    const rx=w/zoom*tipW-radius,ry=h/zoom*tipW-radius;
    const dx=pan(tip.x-eye.x,rx,band),dy=pan(tip.y-eye.y,ry,band);
    let x=eye.x+dx,y=eye.y+dy;
    // Replay 100 ms of rotation around the current centre. Using the same
    // pickup eye for each sample excludes throws and camera translation.
    // At a locked grip only the current silhouette constrains the shot.
    if(free>0){
      for(let i=1;i<=6;i++){
        const t=tick-i*hz/60,k=Math.floor(t),a=root[k],b=root[k+1];
        if(!a||!b)continue;
        rotation.slerpQuaternions(a.q,b.q,t-k).normalize();
        past.copy(local).applyQuaternion(rotation).applyQuaternion(rig.quaternion).add(centre);
        const z=Math.max(.06,1+slope*(eye.z-18-past.z-radius));
        x+=free/7*trailing(dx,pan(past.x-eye.x,w/zoom*z-radius,band));
        y+=free/7*trailing(dy,pan(past.y-eye.y,h/zoom*z-radius,band));
      }
    }
    const tx=aim(x,centre.x,tip.x,Math.max(0,w/zoom*fruitW-fruitRadius),rx);
    const ty=aim(y,centre.y,tip.y,Math.max(0,h/zoom*fruitW-fruitRadius),ry);
    eye.x=lerp(eye.x,tx,side);
    eye.y=lerp(eye.y,ty,side);
    camera.zoom=lerp(camera.zoom,zoom,side);
  };
}
