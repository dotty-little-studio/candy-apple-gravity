import {noise} from './sugar-noise.js';
import {study} from './colors/pigment.js';
// STEP 07-D. The opening is fixed in the room. The camera, stick, peel
// and airborne glass all pass through the same band of window light.
import * as T from 'three/webgpu';
import {uniform,vec3,vec2,screenUV,positionWorld as P,normalWorld as N,positionLocal,
  abs,mix,smoothstep,reflect,fract,floor,sin} from 'three/tsl';
import {sunRay} from './sunlight.js';

const bell=t=>t.pow2().negate().exp();
const strip=(t,r,w)=>smoothstep(r-w,r+w,abs(t)).oneMinus();
export function windowLight(aperture,exposure){
  const air=uniform(0),sun=uniform(new T.Vector3()),cove=uniform(1);
  const opening=uniform(0);
  const origin=uniform(new T.Vector3());
  const spill=uniform(new T.Vector3()),coat=uniform(1);
  // A wide warm shaft with a second, thinner slit and a soft mullion.
  // The long axis follows the projected direction of the sun in the room.
  const band=p=>p.y.mul(.61).add(p.x.mul(.79)).sub(1.16);
  const initial=across=>strip(across,1.06,.53).mul(.74)
    .add(bell(across.add(.32).div(.35)).mul(.21))
    .add(bell(across.sub(1.36).div(.18)).mul(.26))
    .sub(bell(across.sub(.32).div(.094)).mul(.15));
  const illumination=aperture?t=>aperture(t,initial(t)):initial;
  const across=band(P.sub(origin)),beam=illumination(across);
  const light=beam.mul(air);
  // Only daylight inside the opening can be projected through loose sugar.
  const incident=point=>mix(1,smoothstep(.03,.7,illumination(band(point.sub(origin)))),air);
  // Intersect the view with a wall perpendicular to the optical axis.
  // Use the same room coordinates on both sides of the tabletop horizon.
  const windowRect=uniform(new T.Vector4(0,0,6,-6));
  const focalZ=uniform(0),perspective=uniform(0);
  const horizon=smoothstep(14,67,focalZ.sub(P.z)).mul(perspective);
  function frame(camera,rig,shift=0,pan){
    // Move the window with the restored room, not with individual
    // objects. Repeated drops must not drift away from the sunlight.
    origin.value.set(pan?.x??0,shift,pan?.z??0).applyQuaternion(rig.quaternion);
    if(!camera){perspective.value=0;return;}
    const k=camera.depthSlope??0;
    focalZ.value=camera.position.z-18;
    perspective.value=T.MathUtils.smoothstep(k,0,.052);
    const scale=(1+k*T.MathUtils.clamp(3.6+focalZ.value-origin.value.z,1.4,5.6))/camera.zoom;
    windowRect.value.set(camera.position.x-origin.value.x,camera.position.y-origin.value.y,
      (camera.right-camera.left)*scale,(camera.bottom-camera.top)*scale);
  }
  const wall=windowRect.xy.add(screenUV.sub(.5).mul(windowRect.zw));
  // Lose the last stone detail first in the sunlit band. Both ends of
  // the blend are exact, including the frame we stop drawing the plane.
  const spillLight=illumination(band(wall));
  const dissolve=opening.add(opening.mul(opening.oneMinus()).mul(spillLight.sub(.3)).mul(1.22)).clamp();
  function plaster(dye){
    const P=vec3(wall,0),across=band(P),beam=illumination(across);
    const grit=noise(P.xy.mul(110)).mul(.012).add(noise(P.xy.mul(36)).mul(.009))
      .add(noise(P.xy.mul(4.5)).mul(.005));
    const falloff=bell(P.x.add(1.63).div(4.7));
    const bounce=bell(P.y.add(.74).div(2.65)).mul(.029);
    const cool=vec3(.834,.816,.807).add(vec3(.052,.046,.042).mul(falloff)).add(bounce);
    const warm=vec3(1.046,.982,.882).add(vec3(.014,.01,.024).mul(falloff));
    const ceiling=strip(across.add(1.88),.45,.35).mul(.017);
    // Sparse motes suspended in the beam. Their coordinates never depend
    // on t, a hit index, viewport dimensions or the follow-camera target.
    const cell=P.xy.mul(1.68),id=floor(cell);
    const random=k=>fract(sin(id.dot(vec2(39.53,17.2)).add(k)).mul(428.21));
    const q=fract(cell).sub(vec2(random(8.3),random(3.6)).mul(.77).add(.115));
    const r=q.length().div(random(7).mul(.012).add(.005));
    const dust=bell(r).add(bell(r.mul(.24)).mul(.12))
      .mul(smoothstep(.48,.91,random(4.2))).mul(beam.mul(.91).add(.09));
    // A very soft colour return behind the fruit, centred along the
    // incident ray. Only the attached coating contributes to this wash.
    const q0=P.xy.sub(spill.xy);
    const blur=bell(q0.x.div(.86)).mul(bell(q0.y.div(.56)));
    const line=q0.y.sub(q0.x.mul(.43)).add(q0.x.pow2().mul(.93)).add(noise(q0.mul(8)).mul(.017));
    const lobe=bell(q0.x.div(.34)).mul(bell(line.div(.027)).add(bell(line.div(.093)).mul(.41)));
    const pigment=coat.mul(dye.mul(-1.56).exp().oneMinus());
    const scatter=vec3(.104,-.023,-.036).mul(blur)
      .add(vec3(.22,.075,.042).mul(lobe).mul(noise(q0.mul(5)).mul(.64).add(.69)))
      .mul(pigment);
    const spillColor=study?study.cast(scatter).mul(study.clear.add(study.film).mul(.83).oneMinus()):scatter;
    const daylight=mix(cool,warm,beam.mul(falloff.mul(.21).add(.83))).add(spillColor)
      .add(grit).sub(ceiling).add(vec3(.54,.49,.45).mul(dust));
    return exposure?exposure.plaster(daylight,P,beam,dust,grit,windowRect):daylight;
  }
  function illuminate(apple,shell,stick){
    const incidence=N.dot(sun).max(0);
    const inside=air.mul(incidence).mul(beam.mul(.72).add(.28));
    const flow=positionLocal.mul(vec3(17,5,17));
    const wave=vec3(noise(flow),noise(positionLocal.mul(6)),noise(flow.add(4.7))).mul(.028);
    const turn=reflect(vec3(0,0,-1),N.add(wave).normalize());
    // The hot transmitted edge and the two white bars at the window
    // are separate lobes. Both stop at the boundary of the attached coat.
    const side=bell(turn.x.add(.916).div(.165)).mul(strip(turn.y.sub(.19),.51,.19))
      .mul(strip(turn.z.add(.035),.174,.035))
      .mul(strip(turn.z.add(.015),.011,.009).oneMinus())
      .mul(strip(turn.y.sub(.21),.014,.007).oneMinus());
    const rim=bell(N.z.sub(.21).div(.135));
    const glow=inside.mul(rim.mul(1.31).add(.24));
    const tint=vec3(1).add(vec3(.34,.18,.09).mul(inside)).sub(vec3(.045,.105,.09).mul(air));
    const body=shell.material.colorNode;
    // Lose the large studio softbox as the object rises into sunlight.
    const softbox=smoothstep(.11,.51,turn.z).mul(air)
      .mul(strip(turn.y.sub(.37),.47,.19)).mul(smoothstep(.035,.4,turn.x).oneMinus());
    const gloss=body.max(0).pow(1/2.2);
    const white=gloss.b.min(gloss.g).min(gloss.r).sub(.028).max(0);
    const mask=study?softbox.mul(study.optical.mul(.74).oneMinus()):softbox;
    const lacquer=gloss.sub(vec3(1.046,.945,.926).mul(white).mul(mask)).max(0).pow(2.2);
    const edge=vec3(.74,.069,.003).mul(glow);
    shell.material.colorNode=lacquer.mul(tint)
      .add(study?study.dyed(edge).mul(study.clear.add(study.film).mul(.83).oneMinus()):edge)
      .add(vec3(.98,.85,.73).mul(side).mul(light.mul(.9).add(air.mul(.31))));
    if(study)shell.material.colorNode=study.flat(shell.material.colorNode);
    const skin=apple.material.colorNode;
    const honey=noise(positionLocal.mul(83)).mul(.17).add(.91);
    // The red peel absorbs most of the green in the warm window fill.
    // Let the lighter speckles and the stem retain more of that light.
    const reflectance=study?mix(vec3(1),skin.mul(1.17).add(vec3(.06,.034,.3)).clamp(),study.redApple):null;
    // Retain detail on pale yellow skin when the window hits it directly.
    const fill=rgb=>reflectance?rgb.mul(reflectance).mul(study.yellowApple.mul(.48).oneMinus()):rgb;
    apple.material.colorNode=skin.mul(vec3(1).add(vec3(.23,.118,.048).mul(inside)))
      .add(fill(vec3(.205,.128,.024).mul(inside).mul(honey)))
      .add(fill(vec3(.064,.029,.008).mul(air)));
    const wood=stick.material;
    wood.colorNode=wood.colorNode.mul(light.mul(.29).add(1))
      .add(vec3(.48,.31,.121).mul(inside).mul(rim));
  }
  function update(rig,fruit,h,amount,weight=0,stage){
    // Window light can reach the fruit before the marble has gone.
    // A stationary apple in zero gravity also sees the open room.
    const height=T.MathUtils.smoothstep(h,.066,.64-.36*weight);
    // Use the same daylight envelope through touchdown. A tall drop can
    // cover the final 20 mm in a few frames and should not flash white.
    air.value=stage?.light??height;
    opening.value=stage?.open??height;
    cove.value=(1-opening.value)**1.65;
    sun.value.copy(sunRay).negate().applyQuaternion(rig.quaternion);
    spill.value.copy(fruit.position).applyQuaternion(rig.quaternion).add(rig.position)
      .sub(origin.value).addScaledVector(sun.value,-1.57-.18*h);
    coat.value=amount;
  }
  return {air,light,sun,exposure,incident,cove,dissolve,update,illuminate,plaster,frame,horizon};
}
