import {noise as mx_noise_float} from './sugar-noise.js';
import {MathUtils,Vector3} from 'three/webgpu';
import {uniform,vec3,mix,smoothstep,positionWorld,positionLocal} from 'three/tsl';
import {depthPerUnit} from './pursuit.js';
import {study} from './colors/pigment.js';

const {smoothstep:fade,lerp,clamp}=MathUtils;

// The sun stays fixed in the room. Lift the reflected window, dim the
// unlit path through thick sugar and keep the returning half of the ring
// slightly cooler. All three glass passes share these uniforms.
// A second fixed opening beside the first mullion. Use the same irradiance
// for wall, lacquer, shards and receiver. Keep the original falloff at its
// soft edges. No gaze- or fruit-relative light source is added.
export function upperPane(amount){
  return (x,sun)=>{
    const edge=x.add(1.98).abs();
    const pane=smoothstep(.32,.87,edge).oneMinus().mul(.71).mul(amount);
    return sun.add(pane.mul(sun.oneMinus()));
  };
}

export function daylight(room,sugar,amount){
  const {exposure}=room;
  const centre=uniform(new Vector3()),depth=uniform(0);
  const z=positionWorld.z.sub(centre.z);
  const near=smoothstep(.12,2.45,z),far=smoothstep(.22,2.68,z.negate());
  const sun=room.light.mul(amount);
  for(const m of sugar.layers){
    const colour=m.colorNode;
    const white=colour.g.min(colour.b).min(colour.r);
    const bright=smoothstep(.11,.77,white);
    const glaze=vec3(1,.87,.65).mul(bright).mul(study?sun.mul(study.clear.oneMinus()):sun).mul(.27);
    const shade=vec3(.13,.18,.14).mul(amount).mul(room.light.oneMinus())
      .mul(near.mul(.51).add(.49)).mul(bright.oneMinus());
    const air=vec3(.89,.88,.89);
    m.colorNode=mix(colour.mul(shade.oneMinus()).add(exposure?glaze.mul(exposure.lamp):glaze),exposure?air.mul(exposure.sky):air,
      far.mul(depth).mul(.105));
  }
  // The plaster is already in room coordinates. The bright strip runs
  // on through real holes in the belt, never attached to a screen angle.
  const plaster=room.plaster;
  room.plaster=dye=>{
    const light=plaster(dye);
    const shade=smoothstep(.795,.975,light.g).oneMinus();
    const bounce=vec3(.064,.044,.008).mul(shade).mul(amount);
    return light.sub(exposure?bounce.mul(exposure.day):bounce);
  };
  function receiver(apple,skin){
    const lit=apple.material.colorNode;
    // The white room still lights the cheek under a shard. Only the
    // directional fraction can be blocked. Skin relief breaks up the
    // concentrated light returned by the narrow syrup ridges.
    const delta=lit.sub(skin);
    const hot=smoothstep(.03,.31,delta.r).mul(amount);
    const texture=mx_noise_float(positionLocal.mul(19)).mul(.12)
      .add(mx_noise_float(positionLocal.mul(54)).mul(.08));
    const direct=amount.mul(.30).oneMinus().add(texture.mul(hot));
    const diffuse=delta.mul(direct);
    const peak=diffuse.max(0);
    const rolloff=peak.mul(hot).mul(vec3(.65,1.55,1.75)).add(1);
    apple.material.colorNode=skin.add(diffuse.min(0)).add(peak.div(rolloff));
  }
  const p=new Vector3(),axis=new Vector3(),normal=new Vector3();
  // During a curved stroke the early points say very little about tilt.
  // Plates receive every incremental correction, not just the final fit.
  // Estimate the screen plane from the same recent half-turn of input.
  function strokePlane(sweeps,k,from){
    let arc=0;
    normal.setScalar(0);
    for(let i=sweeps.length-1;i>=0&&arc<Math.PI;i--){
      const {s,tick}=sweeps[i];
      if(tick<from)break;
      if(!s.axis||tick>k)continue;
      const amount=Math.min(s.angle,Math.PI-arc);
      normal.addScaledVector(s.axis,amount*Math.exp(-arc*.24));arc+=amount;
    }
    return normal.lengthSq()>.0001&&normal.normalize();
  }
  let band=0,roomToMove=0;
  function measure(seq,tick,hz,rig,fruit,loc,flight){
    const field=seq.field.orbits.findLast(e=>e.tick<=tick);
    centre.value.copy(loc);
    band=roomToMove=0;
    const rise=field?.active?fade((tick-field.tick)/hz,.23,2.45):0;
    const fall=!field?.active&&field?1-fade((tick-field.tick)/hz,0,.66):0;
    const aligned=field?.active&&strokePlane(seq.field.sweeps,tick,field.tick);
    let mass=0,thickness=0,count=0;
    if(rise||fall)for(const item of seq.items){
      const {chip:c,mesh}=item;
      if(!item.released||c.fine)continue;
      p.copy(c.center).applyQuaternion(mesh.quaternion).add(mesh.position).sub(fruit.position);
      const r=p.length();
      if(r<.01||r>4.36)continue;
      const free=fade((tick-c.frame)/hz,.25,1.6)*(1-fade(r,2.85,4.36));
      count+=free;
      if(!aligned)continue;
      const w=free*clamp(c.part.radius,.05,.34);
      mass+=w;
      thickness+=w*Math.abs(p.dot(normal))/r;
    }
    amount.value=(rise+fall)*fade(count,1,16)*flight;
    if(aligned&&mass){
      // A different projected tilt needs different space. A plate escaping
      // to the edge cannot make the whole view pulse or turn the camera.
      const tilt=Math.abs(axis.copy(normal).applyQuaternion(rig.quaternion).z);
      band=amount.value*(1-fade(thickness/mass,.14,.405));
      roomToMove=band*(1-fade(tilt,.48,.87));
    }
    depth.value=band;
  }
  function compose(camera,lens,hand){
    const strength=roomToMove*(1-(hand?.blend??0))*fade(lens,.1,.50);
    const aspect=camera.right/camera.top;
    // A little more parallax separates the front and rear arcs. Open up
    // in portrait; spend some of the spare horizontal space in landscape.
    const fit=lerp(.958,1.071,fade(aspect,.91,1.53));
    camera.zoom*=lerp(1,fit,strength);
    return lens+Math.min(Math.max(0,.123/depthPerUnit-lens),strength*.13);
  }
  return {receiver,measure,compose,amount,reset(){depth.value=amount.value=band=roomToMove=0;},
    state:()=>({band,amount:amount.value})};
}
