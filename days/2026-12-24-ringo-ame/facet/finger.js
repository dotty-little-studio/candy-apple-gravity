import {Vector3 as V,MathUtils} from 'three/webgpu';
export {fingerPicker} from './glass-pick.js';

const {clamp,smoothstep}=MathUtils;

// Sample velocity over the last part of the gesture, allowing the finger
// to stop, reverse or flick. CSS pixels are converted at contact depth.
export function touchShard(p,e){
  return {finger:p,id:e.pointerId,x:e.clientX,y:e.clientY,px:e.clientX,py:e.clientY,
    stamp:e.timeStamp,last:e.timeStamp,path:[{x:e.clientX,y:e.clientY,t:e.timeStamp}],
    goal:p.at.clone(),moved:0};
}
export function slide(g,e){
  const {finger:p,path}=g,x=e.clientX,y=e.clientY,t=e.timeStamp;
  if(x!==g.px||y!==g.py){
    g.moved=Math.max(g.moved,Math.hypot(x-g.x,y-g.y));
    g.px=x;g.py=y;g.last=t;
    path.push({x,y,t});
  }
  while(path.length>2&&path[1].t<t-76)path.shift();
  g.goal.set(x-g.x,g.y-y,0).multiplyScalar(p.scale).applyQuaternion(p.inv).add(p.at);
}
export function motion(g,release=false,orbiting=false){
  const p=g.finger;
  const key={hit:p.hit,id:p.id,local:p.local};
  if(!release)return {...key,goal:g.goal.clone()};
  const a=g.path[0],dx=g.px-a.x,dy=a.y-g.py;
  const elapsed=Math.max(20,release.timeStamp-a.t);
  const quiet=1-smoothstep(release.timeStamp-g.last,24,110);
  const speed=Math.hypot(dx,dy)*p.scale*1000/elapsed;
  const length=g.moved/p.diameter;
  const sweep=smoothstep(g.moved,3,Math.max(10,p.diameter*.047));
  const strength=quiet*sweep*smoothstep(speed,.08,4.8);
  // Short lateral flicks skim across the view. A long stroke carries
  // through the plane, like pressing down with the pad of the finger.
  const through=smoothstep(length,.134,.29);
  const skim=(1-smoothstep(length,.108,.19))*strength*
    (1-smoothstep(release.timeStamp-g.stamp,90,180));
  const tangent=new V(dx,dy,0).normalize().applyQuaternion(p.inv);
  // Flight has a wider dynamic range than the short brush that fans
  // neighbouring sheets. Use world distance per second on every screen.
  // Touchend repeats the last coordinate on phones. Use the time of
  // that actual move; a deliberate pause still fades via quiet.
  const moving=Math.hypot(dx,dy)*p.scale*1000/Math.max(20,g.last-a.t);
  const power=quiet*sweep*clamp(.54*smoothstep(moving,.25,9.6)+.58*moving/(moving+3),0,1);
  const flick=orbiting&&strength>.065&&length>.025?{at:p.at.clone(),dir:tangent.clone(),power}:null;
  const tap=(1-sweep)*(1-smoothstep(release.timeStamp-g.stamp,116,300));
  const impulse=tangent.multiplyScalar(strength*(5.3-1.9*through))
    .addScaledVector(p.forward,.94*tap+strength*(.22+5.9*through));
  const depth=new V(0,0,1).applyQuaternion(p.inv);
  return {...key,release:true,impulse,tap,strength,skim,depth,flick};
}
