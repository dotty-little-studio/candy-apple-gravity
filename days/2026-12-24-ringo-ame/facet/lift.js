import {MathUtils} from 'three/webgpu';

// Open a fissure, then let a still-attached plate bed back down a little.
// The same clock drives the geometry, the optical gap and the next press.
export const openingTime=.054,settleTime=.192;
export function liftValue({from,to,recoil=0,liftAt},time){
  const t=time-liftAt,f=MathUtils.smoothstep(t,0,openingTime);
  return MathUtils.lerp(from,to,f)+recoil*f*(1-MathUtils.smoothstep(t,openingTime,settleTime));
}
