import {noise} from './sugar-noise.js';
import {study} from './colors/pigment.js';
import * as T from 'three/webgpu';
import {daylight,driftX,driftZ} from './sunlight.js';
import {vec4,vec3,vec2,modelViewProjection,positionGeometry,positionLocal as P,mix,uniform,exp,smoothstep,abs,fwidth} from 'three/tsl';
import {material} from './model.js';

// A broad reflection of the window in the satin finish. Anchor it to
// the plane and filter out relief too small to resolve at grazing angles.
function satinWhite(across,light){
  const broad=across.add(.78).div(1.46).pow2().negate().exp();
  const pitch=fwidth(P.xy).length();
  const grain=frequency=>noise(P.xy.mul(frequency))
    .mul(smoothstep(.42,1.35,pitch.mul(frequency)).oneMinus());
  const tooth=grain(62).add(grain(32).mul(.91)).mul(broad.mul(.018).add(.014));
  return mix(vec3(.898,.904,.915),vec3(.956,.949,.933),light)
    .add(vec3(.076,.067,.051).mul(broad)).add(tooth);
}

export function tabletop(rig,y,fruit,ior,dye,room,wood,finish){
  const center=uniform(new T.Vector2()),p=P.xy.sub(center),sugar=uniform(1);
  const surface=uniform(y),lift=uniform(0),falloff=lift.mul(1.7).negate().exp();
  // Plaster XY maps onto table X,-Z. Use the same projected centre as
  // the loose glass on the table, including during the return to 1 G.
  const footprint=p.sub(vec2(driftX,-driftZ).mul(lift.sub(y)));
  const g=x=>exp(x.pow2().negate());
  const across=P.y.add(P.x.mul(.73));
  const light=smoothstep(-1.8,-.3,across).oneMinus();
  const satin=satinWhite(across,light);
  const d=footprint.div(vec2(1.18,1.25)).length();
  const cast=smoothstep(lift.mul(-.105).add(.77),lift.mul(.19).add(1.25),d).oneMinus().mul(lift.mul(-.36).exp());
  // Evaluate the shadow of the flat foot and the bamboo in the
  // rotating fruit frame. A sideways apple rests on its cheek instead.
  const inverseFruit=uniform(new T.Matrix4()),tilt=uniform(0);
  const q=inverseFruit.mul(vec4(P.x,surface,P.y.negate(),1)).xyz;
  const pad=q.xz.sub(vec2(-.037,.009)).length().sub(.664).max(0);
  const ring=g(p.length().sub(.56).div(.34)).mul(falloff);
  const foot=g(pad.div(.134)).mul(g(q.y.sub(y).div(.143)));
  const side=g(p.length().div(.49)).mul(g(lift.div(.29))).mul(.94);
  const a=uniform(new T.Vector3()),b=uniform(new T.Vector3());
  const ray=vec2(driftX,-driftZ);
  const project=end=>vec2(end.x,end.z.negate()).add(ray.mul(end.y.sub(surface)));
  const start=project(a),line=project(b).sub(start);
  const s=P.xy.sub(start).dot(line).div(line.dot(line).max(.00001)).clamp();
  const h=mix(a.y,b.y,s).sub(surface).sub(.04).max(0);
  const shaft=P.xy.sub(start.add(line.mul(s))).length().sub(.036).max(0);
  const bamboo=g(shaft.div(h.mul(.103).add(.022))).mul(h.mul(-2.1).exp()).mul(.88);
  const contact=mix(ring,side.max(foot),tilt).max(bamboo);
  const red=g(p.sub(vec2(.83,-.04)).length().div(.67));
  // The breast of the apple casts a broad shadow. The irregular skirt
  // below it bends daylight into short arcs of uneven width.
  const ripple=noise(p.mul(9)).mul(.018).add(noise(p.mul(21)).mul(.007));
  const edge=p.sub(vec2(.33,0)).length().sub(.88).add(ripple);
  const focus=g(abs(edge).div(.029)).mul(.53).add(g(edge.div(.089)).mul(.42))
    .mul(red).mul(noise(p.mul(6)).mul(.52).add(.75));
  const projected=rgb=>study?study.cast(rgb).mul(study.clear.add(study.film).mul(.78).oneMinus()):rgb;
  // A study can change the bare surface. All casts, contacts and the
  // projected rays through loose glass stay common to every finish.
  const base=finish?finish(satin,light):satin;
  const skyCast=room.exposure?cast.mul(room.exposure.dayShadow):cast;
  const rgb=base.sub(vec3(.21,.23,.23).mul(skyCast))
    .sub(vec3(.34,.43,.41).mul(contact))
    .add(projected(vec3(.23,-.026,-.041)).mul(red).mul(sugar)).add(projected(vec3(.42,.12,.034)).mul(focus).mul(sugar));
  const plaster=room.plaster(dye);
  const wallMat=material(plaster);
  wallMat.vertexNode=vec4(positionGeometry.xy,.999999,1);
  wallMat.depthWrite=false;
  const wall=new T.Mesh(new T.PlaneGeometry(2,2),wallMat);
  wall.renderOrder=-100;wall.frustumCulled=false;
  const stone=room.exposure?room.exposure.stone(rgb,light,P.xy,p,lift):rgb;
  const plane=new T.Mesh(new T.PlaneGeometry(340,340),material(mix(stone,plaster,room.dissolve.max(room.horizon))));
  // The plane draws behind all glass, including as it leaves. A single
  // pipeline avoids a shader compilation on the first zero-G frame.
  plane.renderOrder=-80;plane.material.depthWrite=false;
  // In a very wide orthographic view the stone can cross both clips.
  // Only then draw it as a backdrop, keeping the original XY, W and UV.
  const clip=modelViewProjection,backdrop=uniform(0),normal=new T.Vector3();
  plane.material.vertexNode=vec4(clip.xy,backdrop.greaterThan(0).select(clip.w.mul(.99998),clip.z),clip.w);
  function cropped(camera){
    if(!camera||camera.depthSlope)return false;
    normal.set(0,1,0).applyQuaternion(rig.quaternion);
    const d=normal.dot(camera.position)-normal.dot(rig.position)-plane.position.y;
    normal.applyQuaternion(camera.quaternion.clone().invert());
    const span=(Math.abs(normal.x)*camera.right+Math.abs(normal.y)*camera.top)/camera.zoom;
    return d-span<camera.near*normal.z||d+span>camera.far*normal.z;
  }
  plane.rotation.x=-Math.PI/2;plane.position.y=y;rig.add(plane);
  // Keep the finite drawing patch near a long throw. Translate vertices
  // in table coordinates so veins, projected light and shadows stay put.
  let tileX=0,tileZ=0;
  const sun=daylight(rig,y,fruit,ior,dye,room.cove,room.exposure);
  function update(items,age,lit=1,camera,weight=0,stage){
    room.frame(camera,rig,(stage?.home??y)-y,stage?.pan);
    surface.value=plane.position.y=stage?.y??y;
    plane.visible=stage?.open!==1;
    backdrop.value=plane.visible&&cropped(camera)?1:0;
    if(plane.visible){
      const x=Math.round(fruit.position.x/128)*128,z=Math.round(fruit.position.z/128)*128;
      if(x!==tileX||z!==tileZ){
        plane.geometry.translate(x-tileX,tileZ-z,0);
        tileX=x;tileZ=z;
      }
    }
    wall.visible=!!camera?.depthSlope||!plane.visible;
    fruit.updateMatrix();
    const ends=wood.endpoints();
    a.value.copy(ends[0]);b.value.copy(ends[1]);
    inverseFruit.value.copy(fruit.matrix).invert();
    tilt.value=1-T.MathUtils.smoothstep(fruit.matrix.elements[5],.84,.999);
    lift.value=Math.max(0,fruit.position.y-surface.value+y);
    room.update(rig,fruit,Math.max(0,fruit.position.y-(stage?.level??y)+y),lit,weight,stage);
    sugar.value=lit*Math.exp(-1.6*lift.value);
    center.value.set(fruit.position.x,-fruit.position.z);
    sun.update(items,age,surface.value);
  }
  return {update,wall,plane,enabled:sun.enabled,material:sun.material};
}
