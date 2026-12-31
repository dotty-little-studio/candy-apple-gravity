import {Vector3 as V,MathUtils} from 'three/webgpu';
const {clamp,lerp,smoothstep}=MathUtils;

// The fracture has already been resolved when these terms are applied.
// A slow press spends most of its work lifting the last lip. Keep the
// COM and angular motion inherited at separation, soften only the kick.
export function lightTouch(hit){
  return hit.press&&!hit.fromTurn ? 1-smoothstep(hit.flick??0,.04,.94) : 0;
}

// Local parameters for the free-flight stage only. 1 scene unit = 38 mm.
// radius of gyration and mass per shell area distinguish a substantial
// curved plate from a similarly wide, ragged strip of spun sugar.
export function flightProfile(part,m){
  const span=Math.sqrt((m.inertia.x+m.inertia.y+m.inertia.z)/(2*m.mass));
  const area=part.area||Math.PI*part.radius**2;
  const gauge=clamp(10*m.mass/(1.49*38**2*.01*area),.22,3);
  const sheet=smoothstep(span,.031,.161);
  const broad=part.kind==='plate'||part.kind==='wing'||part.meridian;
  const large=Math.max(sheet,broad?.68:0);
  const drag=clamp((1.2/gauge)**.43,.72,1.6);
  const dust=part.kind==='dust',grit=part.kind==='grit';
  return {
    large,
    // Broadside drag on a thin plate, in addition to Rapier's low-speed damping.
    resistance:dust?0:clamp(.56/gauge,.19,.86),
    air:drag*(dust?3.45:grit?1.08:lerp(.52,.101,large)),
    spinAir:drag*(dust?3.8:grit?1.23:lerp(.58,.12,large)),
    // Allow a glancing flick to carry farther than an unassisted peel.
    gain:lerp(dust?.26:grit?.228:.195,.084,large)*clamp((.94/gauge)**.16,.82,1.19),
    turn:lerp(.52,.227,large),
  };
}

// Retain the local fan, inherited velocity and paired reaction. Only the
// post-break release energy and the direction of the last hinge change.
export function freeImpulse(chip,hit,impulse,rotation,n){
  const weight=1-Math.sqrt(hit.g??1);
  if(!weight)return 1;
  const {part,m,profile}=chip;
  const {large,gain,turn}=profile;
  const glancing=hit.flick??0;
  const raw=impulse.length();
  const speed=raw/m.mass;
  if(large>0&&raw>0){
    const dir=impulse.clone().normalize();
    if(part.joint){
      const {axis,pivot,angle}=part.joint;
      const tangent=new V().crossVectors(axis,m.center.clone().sub(pivot)).applyQuaternion(rotation);
      if(tangent.lengthSq()>1e-8){
        tangent.normalize().multiplyScalar(Math.sign(angle)||1);
        if(tangent.dot(n)<0)tangent.negate();
        dir.lerp(tangent,large*.25*(1-glancing*.55)).normalize();
      }
    }
    // Leave the actual contact surface instead of punching through it
    // on a vertical swipe. The departure direction remains unconstrained.
    dir.addScaledVector(n,Math.max(0,.38-dir.dot(n))).normalize();
    impulse.lerp(dir.multiplyScalar(raw),large*weight);
  }
  // A near-detached, slowly peeled lip should still separate cleanly.
  const scale=lerp(gain,Math.max(gain,.153),1-smoothstep(speed,3,13));
  // A swift swipe bends the detached lip outward. Some of the energy
  // has already gone into the crack. Limit the excess impulse at the
  // seam, not the motion inherited from the turning fruit. Loose powder
  // keeps its short initial spray.
  const v=speed*scale;
  const bend=smoothstep(v,1.8,2.6)*(part.kind==='dust'?0:1);
  if(bend&&large&&part.normal){
    const outward=n.clone().normalize();
    const tangent=impulse.clone().projectOnPlane(outward);
    const normalSpeed=Math.max(.001,impulse.dot(outward));
    const slip=1-.51*bend*weight;
    const opening=tangent.multiplyScalar(slip).addScaledVector(outward,normalSpeed).normalize();
    impulse.lerp(opening.multiplyScalar(raw),weight*large).setLength(raw);
  }
  const spread=lerp(1,Math.min(1,1.23/Math.max(.001,v)),bend*.94);
  const gentle=lightTouch(hit)*large;
  impulse.multiplyScalar(lerp(1,scale*spread*(1-.47*gentle),weight));
  return lerp(1,turn*lerp(1,.55,bend*large)*(1-.36*gentle),weight);
}

// Turning a broad curved plate sweeps air at both ends. Use the rim
// speed from the instantaneous angular velocity, not distance or time
// since impact. A spin about the face normal presents much less area.
const flow=new V(),normal=new V(),spin=new V();
export function coast(c,dt){
  const {body,part,profile}=c;
  const v=flow.copy(body.linvel());
  const moving=v.lengthSq()>.84*.84;
  if(!moving&&!profile.large)return;
  const axis=normal.copy(part.normal).applyQuaternion(body.rotation());
  let changed=false;
  if(profile.large){
    spin.copy(body.angvel());
    const axial=spin.dot(axis);
    const rim=part.radius*Math.sqrt(Math.max(0,spin.lengthSq()-.79*axial*axial));
    const sweep=smoothstep(rim,1.1,1.76);
    if(sweep){
      const load=dt*profile.large*profile.resistance*sweep*Math.min(2.1,rim);
      v.multiplyScalar(1/(1+load*.91));
      body.setAngvel(spin.multiplyScalar(1/(1+load*.19)),false);
      changed=true;
    }
  }
  if(moving){
    const vn=axis.dot(v),excess=Math.max(0,Math.abs(vn)-.84);
    if(excess>0){
      const k=dt*excess*profile.resistance;
      v.addScaledVector(axis,-vn*k/(1+k));
      changed=true;
    }
  }
  if(changed)body.setLinvel(v,false);
}
