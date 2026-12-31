import {noise} from './sugar-noise.js';
import {attribute,positionLocal,uv,abs,smoothstep,vec3,mix} from 'three/tsl';

// A milky core with sparse pale flecks. Fixed in the sugar's own coordinates.
// The view-dependent specular term remains separate from this mask.
export function fractureDust(edge,P=positionLocal){
  const bruise=attribute('bruise','float');
  const rim=abs(uv().y.sub(.5)).mul(2).pow(4);
  // Tilt and curl the damage across the thickness, independent of edge UVs.
  const curl=vec3(noise(P.mul(28)),noise(P.mul(44)),noise(P.mul(36))).mul(.008);
  const q=P.add(curl);
  const clusters=noise(q.mul(58)),grain=noise(q.mul(147));
  const grit=noise(P.mul(421).add(vec3(2,11,5)));
  const broken=bruise.mul(.65).add(.12).add(clusters.mul(.68)).add(grain.mul(.32));
  const cloud=smoothstep(.28,.70,broken);
  const speck=smoothstep(.12,.48,grit.add(grain.mul(.56)));
  const face=mix(smoothstep(.40,.86,bruise).mul(.66),rim.mul(.28).add(.72),edge);
  const mist=cloud.mul(face).mul(speck.mul(.37).add(.67)).clamp();
  return {mist,grain,glints:speck.mul(mist)};
}
