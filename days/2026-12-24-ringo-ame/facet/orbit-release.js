import {Vector3 as V,Quaternion,MathUtils} from 'three/webgpu';
import {innerReach,outerReach} from './orbits.js';
const {clamp,smoothstep,lerp}=MathUtils;

// The near arc projects almost horizontally, even where the radius
// projected on the screen points sideways too. Resolve a hard stroke
// against that arc in its own plane. Keep outward, vertical and slow
// gestures on the existing release law.
function counterStroke(o,n,r,dir,depth,power,out,initial,retain,massFactor,velocity){
  if(!o.band||power<=.44||o.axis.dot(o.band)<.38)return 0;
  const path=new V().crossVectors(o.band,n).normalize();
  const projected=path.clone().projectOnPlane(depth);
  const view=smoothstep(projected.length(),.38,.79)*smoothstep(Math.abs(n.dot(depth)),.16,.62);
  projected.normalize();
  const sense=-dir.dot(projected);
  const strength=view*smoothstep(sense,.73,.967)*smoothstep(power,.44,.76)*
    (1-smoothstep(Math.abs(out),.85,.993))*(1-smoothstep(r,innerReach,outerReach));
  if(!strength)return 0;
  const up=new V().crossVectors(n,path);
  const slip=dir.dot(new V().crossVectors(depth,projected));
  const push=massFactor*(1.04+2.67*power)*power;
  const target=initial.clone().multiplyScalar(retain);
  target.addScaledVector(path,-push*sense);
  target.addScaledVector(up,slip*push*.72-clamp(o.band.dot(n)*r,-.52,.52)*.78);
  target.addScaledVector(n,out*push*.16);
  velocity.lerp(target,strength);
  return strength*smoothstep(-velocity.dot(path),.12,.71);
}

// Interpret the last stroke in the sky plane. Radially out/in, along
// the orbit and out of its plane are continuous components of one throw.
// Returns a velocity *change*; the contact point still supplies the spin.
export function releaseVelocity(c,k,fruit,center,v,response,held){
  const {dir,power}=k.flick;
  const n=center.clone().sub(fruit.translation());
  const r=n.length();
  n.normalize();
  const screen=n.clone().projectOnPlane(k.depth);
  const visible=smoothstep(screen.length(),.08,.32);
  screen.normalize();
  const out=dir.dot(screen)*visible;
  const across=dir.clone().addScaledVector(screen,-out);
  const drift=new V().copy(fruit.linvel());
  // The compliant contact already moved the plate. Do not add that
  // velocity a second time. Short strokes retain the pre-contact orbit.
  const initial=c.incoming.clone().sub(drift);
  const retain=1-smoothstep(held,.135,.42);
  const velocity=initial.clone().multiplyScalar(retain);
  const massFactor=lerp(1,response,.34);
  const push=massFactor*(.07+1.14*power+1.96*power*power);
  const o=c.orbit;
  const free=smoothstep(r,innerReach,outerReach);
  const direct=velocity.clone().multiplyScalar(.50-.38*power)
    .addScaledVector(n,out*push).addScaledVector(across,push);
  if(o&&r<outerReach){
    const heading=new V().crossVectors(o.axis,n).normalize();
    const pole=new V().crossVectors(n,heading);
    const pro=across.dot(heading),tilt=across.dot(pole);
    const turn=tilt*(.24+1.27*power);
    const kick=pro*(.095+.72*power)*massFactor;
    const speed=velocity.dot(n);
    velocity.addScaledVector(n,-speed);
    velocity.addScaledVector(heading,kick).applyAxisAngle(n,turn);
    velocity.addScaledVector(n,speed+out*push);
    velocity.lerp(direct,free);
    const counter=counterStroke(o,n,r,dir,k.depth,power,out,initial,retain,massFactor,velocity);
    if(o.band||o.encounter){
      o.counter=counter;
      o.encounter=null;
    }
    // Reorient the plane with the actual impulse. A prograde stroke
    // raises the opposite side of the ellipse; braking lowers it.
    const h=new V().crossVectors(n,velocity);
    if(h.lengthSq()>.028){
      o.axis.copy(h).normalize();
      o.departure=null;
    }
    const travel=Math.max(counter,smoothstep(Math.abs(pro),.08,.84)*(1-free));
    if(travel>0){
      // Once the sense has flipped, more speed raises the opposite
      // side again. A braking kick by itself still lowers that side.
      const a=clamp(lerp(o.R+kick*.73,r+.37*(h.length()/r-1),counter),o.clearance+.12,2.43);
      const sign=counter>.5?Math.sign(a-r):Math.sign(pro);
      const e=clamp(Math.abs(1-r/a),.065,.25);
      o.R=lerp(o.R,a,travel);
      o.e=lerp(o.e,e,travel);
      o.peri.applyQuaternion(new Quaternion().setFromUnitVectors(o.plane,o.axis));
      o.plane.copy(o.axis);
      const target=n.clone().multiplyScalar(sign).projectOnPlane(o.axis).normalize();
      const theta=Math.atan2(o.axis.dot(new V().crossVectors(o.peri,target)),o.peri.dot(target));
      o.peri.applyAxisAngle(o.axis,theta*travel);
    }
  }else velocity.copy(direct);
  return velocity.add(drift).sub(v).clampLength(0,9);
}
