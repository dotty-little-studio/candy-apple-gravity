import {noise} from './sugar-noise.js';
import {study} from './colors/pigment.js';
import {foreground} from './focus.js';
import {fractureDust} from './frost.js';
import {atlas,path} from './trace.js';
import {openingTime,settleTime} from './lift.js';
import {poseSheet} from './flight.js';
import {sunRay} from './sunlight.js';

import * as T from 'three/webgpu';
import {magnification} from './pursuit.js';
import {float,texture,texture3D,modelWorldMatrix,vec2,vec3,vec4,attribute,positionLocal as P,positionWorld,normalWorld as N,reflect,
  screenUV,viewportTexture,uv,uniform,mix,abs,exp,smoothstep} from 'three/tsl';

// Sort intersecting screen bounds into at most three back-to-front captures.
export function glass(ior,dye,shell,field,bendScale=1,room){
  const exposure=room?.exposure;
  const fromWindow=rgb=>exposure?rgb.mul(exposure.lamp):rgb;
  const dyed=(r,g,b)=>study?study.dyed(vec3(r,g,b)):vec3(r,g,b);
  const soft=foreground(),aperture=uniform(1);
  const volume=texture3D(field),deflection=uniform(bendScale);
  const fruitPose=uniform(new T.Matrix4()),age=uniform(0);
  const daylight=uniform(sunRay.clone().negate());
  const tree=atlas(),tex=texture(tree.map),plane=uniform(new T.Vector4()),apple=uniform(new T.Vector3());
  const scale=uniform(new T.Vector2()),poses=poseSheet();
  const pupil=uniform(new T.Vector4(0,0,0,0));
  function face(hinged=false){
    const info=attribute('traceInfo','vec2'),edge=info.y;
    const m=new T.MeshBasicNodeMaterial();
    const instance=hinged?null:poses.nodes();
    if(instance)m.positionNode=instance.position;
    const local=instance?.local??P,normal=instance?.normal??N,world=instance?.world??modelWorldMatrix;
    const fine=instance?.fine??float(0);
    const {mist,grain,glints}=fractureDust(edge,local);
    const h=attribute('filmMM','float');
    const fleck=noise(local.mul(138)), ripple=noise(local.mul(33));
    const curl=vec3(noise(local.mul(57)),noise(local.mul(89)),noise(local.mul(71)));
    const lip=attribute('lipField','vec4');
    const shoulder=smoothstep(.015,.31,lip.w).oneMinus().mul(edge.oneMinus());
    const bevelN=world.mul(vec4(lip.xyz,0)).xyz;
    const roll=shoulder.pow2().mul(fleck.mul(.18).add(.28)).mul(fine.mul(.62).oneMinus());
    // Low waves left by drainage are fixed to the sheet. Strong, high
    // frequency normal noise would dissolve the projected silhouette.
    const flow=local.mul(vec3(14,6,15));
    const film=vec3(noise(flow),noise(flow.add(vec3(4,19,3))),noise(flow.add(vec3(21,3,9))));
    const slope=world.mul(vec4(film,0)).xyz;
    // Follow the flow frozen into the plate. Bending the entrance ray
    // also displaces its exit point, so the peel and floor move together.
    const flowSlope=study?study.amber.mul(.018).add(.024):.024;
    const n=normal.add(bevelN.mul(roll)).add(slope.mul(flowSlope))
      .add(vec3(fleck,ripple,0).mul(vec3(.0018,.005,0)))
      .add(curl.mul(edge.mul(.094).add(mist.mul(.034)))).normalize();
    // Match the virtual pupil used to draw and pick this facet.
    const d=positionWorld.sub(pupil.xyz);
    const viewW=pupil.w.mul(d.z).oneMinus();
    const eye=vec3(d.xy.mul(pupil.w),viewW.negate()).normalize();
    // A smoothed normal at a folded rim may turn past the viewer even
    // on a front-facing triangle. Avoid turning the whole facet into a
    // mirror. Keep a narrow real sun reflection on the entrance surface.
    const cosine=abs(n.dot(eye)).clamp(), r=reflect(eye,n);
    const trace=path(tex,volume,info.x,local,n,world,ior,h.div(38),plane,apple,fruitPose,float(hinged?1:0),eye,viewW,pupil.w);
    const result=trace.element(0),power=trace.element(1),rear=trace.element(2);
    const shift=result.xy.mul(scale).mul(deflection);
    const bg=viewportTexture(screenUV.add(shift).clamp(.002,.998)).rgb;
    // Absorption in *linear* light. Millimetres are integrated along the
    // path, including internal reflections, not the gap behind the candy.
    const mm=result.z.mul(38);
    const density=mm.mul(dye);
    const thick=smoothstep(1.44,4.9,h.max(mm.min(7))).mul(smoothstep(.06,.94,dye));
    // Keep thin, freshly separated slivers transmissive. The same ray
    // through a deep fold or multiple internal bounces turns garnet.
    const coatingSheen=study?.sheen(cosine);
    const tint=study?study.absorb(vec3(-.097,-2.03,-1.82),density,1.18).mul(coatingSheen.oneMinus()):
      exp(vec3(-.097,-2.03,-1.82).mul(density));
    const direct=n.dot(daylight).abs();
    const lightPath=h.mul(dye).div(direct.max(.34));
    const incident=study?study.absorb(vec3(-.088,-2.23,-1.69),lightPath,1.25).mul(study.sheen(direct).oneMinus()):
      exp(vec3(-.088,-2.23,-1.69).mul(lightPath));
    const f0=ior.sub(1).div(ior.add(1)).pow2();
    const fresnel=cosine.oneMinus().pow(5).mul(f0.oneMinus()).add(f0);
    const box=(x,w)=>smoothstep(w,w+.042,abs(x)).oneMinus();
    const pane=box(r.x.add(r.y.mul(.27)).add(.34),.36).mul(box(r.y.sub(.36),.24))
      .mul(smoothstep(.1,.55,r.z)).mul(box(r.x.add(.41),.021).oneMinus());
    const sun=r.dot(daylight).max(0).pow(490);
    const gleam=r.x.sub(.75).mul(24).pow2().negate().exp().mul(box(r.y,.34));
    const skylight=box(r.x.add(.25),.23).mul(box(r.y.add(.62),.19)).mul(smoothstep(.22,.52,r.z.negate()));
    const glancing=box(r.y.add(.815).add(r.x.mul(.14)),.018).mul(smoothstep(.05,.55,r.z.negate()));
    const sky=vec3(.55,.49,.46).mul(r.y.mul(.32).add(.41));
    const ambient=mix(sky,vec3(.91,.83,.77),smoothstep(.67,.99,r.y.negate()));
    const env=exposure?exposure.surround(ambient,r):ambient;
    const rimPane=box(r.x.sub(.41).add(r.y.mul(.22)),.035).mul(box(r.y.add(.22),.49))
      .mul(smoothstep(-.14,.42,r.z));
    const streak=box(r.y.sub(.17).sub(r.x.mul(.28)),.026).mul(box(r.x.sub(.33),.56))
      .mul(smoothstep(.19,.61,r.z.negate()));
    // A wide sunlit return and a narrow frame reflected in its lower
    // edge, evaluated in ray direction as the plate turns in flight.
    const strip=r.y.add(r.x.mul(.18));
    const transom=box(strip.add(.28),.014).mul(box(r.x.sub(.1),.63))
      .mul(smoothstep(.28,.63,r.z));
    const sideWall=r.x.add(r.y.mul(.29));
    const bounce=box(sideWall.add(.78),.055).mul(box(r.y,.57));
    const horizon=box(strip.add(.14),.07).mul(smoothstep(.23,.79,r.z.negate()));
    const wash=strip.add(.56).mul(5).pow2().negate().exp().mul(.23);
    const window=transom.mul(.72).add(bounce.mul(.56)).add(horizon.mul(.3)).add(wash).add(rimPane.mul(.48).add(streak.mul(.77)).add(pane.mul(.94)).add(sun.mul(5.2)).add(gleam.mul(.46)).add(skylight.mul(.66)).add(glancing.mul(.72)));
    // A narrow internal return is coloured by a second path through
    // the film. Only the front specular reflection can stay pure white.
    const secondPane=box(rear.x.add(rear.y.mul(.27)).add(.34),.35).mul(box(rear.y.sub(.36),.24))
      .mul(smoothstep(.1,.55,rear.z)).mul(box(rear.x.add(.41),.021).oneMinus());
    const sunBack=rear.dot(daylight).max(0).pow(315);
    const glimmer=box(rear.x.sub(.39).add(rear.y.mul(.2)),.034).mul(box(rear.y.add(.22),.49))
      .mul(smoothstep(.08,.43,rear.z));
    const redFrame=box(rear.y.add(rear.x.mul(.18)).add(.28),.028)
      .mul(box(rear.x.sub(.1),.63)).mul(smoothstep(.2,.58,rear.z));
    const secondary=secondPane.mul(.63).add(sunBack.mul(4)).add(glimmer.mul(.67)).add(redFrame.mul(.78));
    const exit=power.x;
    const returnLight=fromWindow(vec3(1,.83,.59)).mul(secondary).mul(tint).mul(tint)
      .mul(exit.oneMinus().mul(6).add(.26).min(1));
    // Internal reflections turn the edge wine red. Diffuse white is
    // confined to the fractured, micro-chipped boundary.
    const back=dyed(.52,.07,.09).mul(exit.oneMinus()).mul(tint);
    // Deep folds receive a red diffuse return from the white stone.
    // Keep the thin-film path unchanged while softening the black core.
    const diffuse=smoothstep(1.5,6.8,density).mul(.095).mul(n.y.mul(.26).add(.74));
    const through=bg.mul(tint).mul(exit).add(back).add(returnLight)
      .add(dyed(1,.012,.027).mul(diffuse));
    // Thin window bars near the ceiling, reflected in a low rolling sheet.
    // Their location follows the reflected ray, including the broken rim.
    const height=positionWorld.dot(plane.xyz).sub(plane.w).max(0);
    const low=smoothstep(.04,.58,height).oneMinus();
    const skylightRay=r.z.add(r.x.mul(.32)).add(.21);
    const lintel=box(skylightRay,.019).add(box(skylightRay.sub(.087),.009).mul(.48))
      .mul(box(r.x.add(.03),.42)).mul(smoothstep(.69,.94,r.y));
    const ceiling=skylightRay.mul(7).pow2().negate().exp().mul(.14).mul(r.y.max(0));
    // A cut edge sees neighbouring red glass and the return off the
    // table. Separate that broad lobe from the untinted direct glints.
    const occluded=thick.mul(low.mul(.22).add(.72)).add(edge.mul(.26)).clamp();
    // Distinguish the narrow first-surface return from the tinted light
    // crossing the inner face. Broad white lobes make grazing edges look
    // metallic in the shadow of the fruit.
    const grazing=smoothstep(.29,.86,fresnel);
    const surround=mix(env.mul(.64),dyed(.39,.008,.021),
      occluded.add(grazing.mul(.65)).clamp());
    const spec=window.sub(sun.mul(5.2)).max(0).add(low.mul(lintel.mul(.72).add(ceiling)));
    const fresnelRough=fresnel.mul(occluded.mul(.46).oneMinus());
    const white=spec.pow(1.65).mul(fresnel.mul(2.7).add(.20).min(.67))
      .mul(occluded.mul(.95).oneMinus());
    const flash=r.dot(vec3(-.32,.42,.85).normalize()).max(0).pow(270)
      .add(r.dot(vec3(.65,.16,.74).normalize()).max(0).pow(430));
    const pin=sun.mul(2.1).add(pane.pow(5).mul(.18).mul(edge.oneMinus()))
      .add(flash.pow(2).mul(.86))
      .mul(fresnel.mul(2.3).add(.51));
    // Thin moving fragments catch a broken line of the window across
    // the curved margin. It slides off the edge as the facet rotates.
    const lipReturn=bevelN.dot(daylight).abs().mul(.61).add(direct.mul(.39));
    const caress=shoulder.mul(smoothstep(.35,.79,lipReturn.add(fleck.mul(.21))))
      .mul(r.y.add(r.x.mul(.17)).sub(.19).mul(7).pow2().negate().exp())
      .mul(low.mul(.76).oneMinus()).mul(.86);
    const reflection=surround.mul(fresnelRough).add(fromWindow(vec3(1,.94,.89)).mul(white.add(pin).add(caress)));
    const edgeLight=shoulder.mul(.62).add(edge.mul(.58)).clamp();
    const guided=incident.mul(tint).mul(direct.mul(.56).add(.22))
      .mul(edgeLight.mul(.71).add(fine.mul(.19)).add(.105))
      .mul(smoothstep(.28,1.2,dye)).mul(low.mul(.78).oneMinus());
    const body=through.mul(fresnelRough.oneMinus()).add(reflection).add(guided);
    const bevel=shoulder.mul(attribute('bruise','float').mul(.6).add(.4));
    const bevelLight=smoothstep(.26,.69,noise(local.mul(85)).add(n.y.mul(.31)))
      .mul(bevel).mul(vec3(1,.65,.35)).mul(occluded.mul(.79).oneMinus());
    const rim=abs(uv().y.sub(.5)).mul(2).pow(10).mul(edge);
    const rough=dyed(.115,.002,.009).mul(n.y.mul(.34).add(.64).add(grain.mul(.21)));
    const broken=body.mul(dyed(.76,.38,.43)).add(rough)
      .add(reflection.mul(.23)).add(dyed(.8,.12,.078).mul(rim).mul(glints.add(.09)));
    const haze=vec3(.73,.43,.28).mul(.5).add(vec3(.21,.12,.12).mul(grain));
    const pores=noise(local.mul(119).add(vec3(7,33,0)));
    const halo=smoothstep(.55,.68,pores).mul(smoothstep(.69,.76,pores).oneMinus());
    const dot=smoothstep(.685,.79,pores);
    const crystal=mix(body.mul(bevel.mul(.37).oneMinus()),broken,edge)
      .add(bevelLight.mul(.54)).mul(dot.mul(.4).oneMinus())
      .add(vec3(.7,.43,.18).mul(halo).mul(.36));
    m.colorNode=mix(crystal,haze,mist.mul(.205).mul(thick.mul(.77).oneMinus()))
      .add(vec3(1,.94,.79).mul(glints.mul(.54)).mul(n.y.mul(.36).add(.53)));
    if(!hinged){
      // At a sub-millimetre edge the entire visible facet can fall inside
      // the large plate's bevel. Preserve the actual refracted image there.
      const flank=edge.mul(fresnel.mul(.37).add(.27));
      const clear=body.mul(mist.mul(.12).oneMinus()).mul(vec3(1,.81,.77).mul(flank).oneMinus())
        .add(haze.mul(mist.mul(.12))).add(reflection.mul(flank))
        .add(vec3(1,.94,.86).mul(glints.mul(.27).add(window.mul(.12).mul(occluded.oneMinus()))));
      m.colorNode=mix(m.colorNode,clear,fine.mul(.94));
    }
    if(study){
      // A colourless plate cannot glow with the white background twice.
      // Conserve the transmitted share at both interfaces and let grazing
      // angles return the darker room. Preserve the small window glints.
      const shade=env.mul(vec3(.48,.53,.61));
      const split=exit.mul(fresnel.oneMinus());
      // Blue cut faces sample the same refracted background as the middle.
      // Tint the internal return along the traced path instead of leaving
      // a dense, constant strip of pigment around a thin piece.
      const roughnessOfCut=grain.mul(.6).add(mist.mul(.47)).add(.54).clamp();
      const skylight=incident.mul(direct.mul(.43).add(.13)).mul(edgeLight)
        .mul(roughnessOfCut).mul(exit.oneMinus());
      const depth=mix(shade,shade.mul(tint.sqrt()).add(skylight),study.azure);
      const clear=mix(depth,bg.mul(tint),split)
        .mul(edgeLight.mul(.26).oneMinus()).add(returnLight.mul(.35))
        .add(fromWindow(vec3(1,.98,.94)).mul(white.add(pin).add(caress).add(glints.mul(.32))));
      const clarity=study.clear.add(study.azure.mul(edgeLight.mul(.29).add(.57)));
      // The actual exit ray already sees the peel, stone or a layer of
      // sugar behind this one. Keep the background detail on the cut face
      // too. Only light that travelled inside the sugar takes on its dye.
      const transmitted=bg.mul(tint).mul(exit);
      const internal=env.mul(tint).mul(exit.oneMinus()).add(returnLight)
        .add(skylight.mul(tint.sqrt()).mul(.58));
      // A long internal route may absorb the view almost completely.
      // Nearby chips still admit sunlight on the short route across the
      // thickness. Their orientation breaks up the otherwise dark rim.
      const diffuseSky=study.absorb(vec3(0),h.mul(dye),2.3);
      const cutLight=incident.pow2().mul(lipReturn.pow2().mul(.53))
        .add(diffuseSky.mul(n.y.mul(.17).add(.26)).mul(mist.mul(.7).add(.64)));
      const side=cutLight.mul(roughnessOfCut).mul(smoothstep(1.8,6.4,density)).mul(edgeLight);
      const paneReturn=white.add(pin).add(caress).add(glints.mul(.41))
        .add(spec.pow2().mul(edgeLight).mul(.57));
      const amber=transmitted.mul(dot.mul(.3).oneMinus()).add(internal).add(side).mul(fresnel.oneMinus())
        .add(env.mul(fresnel)).add(fromWindow(vec3(1,.99,.965)).mul(paneReturn.add(halo.mul(direct).mul(.29))))
        .add(bevelLight.mul(.28));
      const glass=mix(m.colorNode,clear,clarity);
      // A second air interface exposes the pass band. Background detail
      // follows the traced exit, while the complementary reflection comes
      // from the window in the mirror direction. Never add two white skies.
      const skyBand=r.y.sub(.56).mul(5.7).pow2().negate().exp()
        .mul(smoothstep(-.63,.6,r.z)).mul(.73);
      const source=spec.mul(.91).add(skyBand.mul(.59)).add(sun.mul(3.1))
        .add(streak.mul(.31)).add(lintel.mul(.49));
      const reflected=coatingSheen.mul(env.mul(.097).add(fromWindow(source)))
        .mul(fresnel.oneMinus()).add(env.mul(fresnel).mul(.6));
      const cut=fromWindow(incident).mul(roughnessOfCut).mul(lipReturn.pow2().mul(.73).add(.13))
        .mul(edgeLight).mul(exit.mul(.55).oneMinus());
      const facets=transmitted.mul(dot.mul(.24).oneMinus())
        .add(env.mul(tint).mul(exit.oneMinus()).mul(.81)).add(returnLight.mul(.67))
        .mul(fresnel.oneMinus()).add(reflected).add(cut)
        .add(fromWindow(vec3(1,.985,.951)).mul(pin.add(white.mul(.29)).add(caress.mul(.62)).add(glints.mul(.42))));
      // Refracted detail in a thin plate should survive the bright sky
      // reflection, especially when crossing the fruit's silhouette.
      const detail=bg.mul(study.absorb(vec3(0),density,1.18)).mul(split);
      const backdrop=bg.r.min(bg.g).min(bg.b);
      const preserve=smoothstep(.05,.63,backdrop).oneMinus().mul(.238).add(.016);
      const dichroic=mix(facets,detail.add(facets.mul(split.oneMinus())),
        edgeLight.oneMinus().mul(preserve).mul(spec.oneMinus().clamp()));
      m.colorNode=study.flat(mix(mix(glass,amber,study.amber),dichroic,study.film));
    }
    if(hinged){
      const lift=attribute('lift','vec4'),dt=age.sub(lift.z);
      const phase=smoothstep(0,openingTime,dt);
      const relax=smoothstep(openingTime,settleTime,dt).oneMinus();
      const amount=mix(lift.x,lift.y,phase).add(lift.w.mul(phase).mul(relax));
      // The viewport already contains the exposed peel. Absorption is
      // only over the in-sugar optical path, never the intervening air.
      const filter=study?study.absorb(vec3(-.079,-1.98,-1.57),density,1.12).mul(coatingSheen.oneMinus()):
        exp(vec3(-.079,-1.98,-1.57).mul(mm).mul(dye));
      // Incoming daylight is also filtered before it reaches the peel.
      // The exposed edge receives a little unfiltered side light.
      const solar=study?study.absorb(vec3(-.072,-1.61,-1.25),h.mul(dye)).mul(study.sheen(direct).oneMinus()):
        exp(vec3(-.072,-1.61,-1.25).mul(h).mul(dye));
      const open=smoothstep(.015,.77,amount);
      const lit=mix(bg.mul(solar),bg,open.mul(direct.mul(.53).add(.36)));
      const returning=mix(surround.mul(.52),lit,exit).mul(filter);
      const channel=study?mix(filter.r,filter.r.max(filter.g).max(filter.b),study.optical):filter.r;
      const beneath=returning.mul(.94).add(dyed(.32,.001,.006).mul(channel.oneMinus().mul(3).clamp()));
      const opening=incident.mul(edgeLight.mul(.43).add(.12)).mul(open);
      const inside=mix(beneath,surround,fresnel).add(opening)
        .add(vec3(1,.91,.84).mul(pane.mul(.78).add(sun).add(gleam.mul(.2))));
      const broken=dyed(.16,.002,.008).add(returning.mul(.68)).add(opening)
        .add(vec3(1,.72,.61).mul(mist.mul(.21).add(glints.mul(.52)).add(pane.mul(.38))));
      const glass=mix(inside,broken,edge);
      // As the fruit and film part, the exposed lip starts to admit white
      // light from behind. The foot of the hinge stays over the peel.
      const ingress=study?study.azure.mul(open).mul(edgeLight.mul(.38).add(.44))
        .add(study.amber.mul(mix(open,1,edgeLight.mul(.74)))):null;
      // Match the free sheet as the gap widens. The cut already has air
      // on both sides and can flash colour before the plate comes loose.
      const lifted=study?study.flat(mix(glass,m.colorNode,ingress.add(study.film))):glass;
      const bonded=mix(shell.material.colorNode,lifted,smoothstep(0,.48,amount).mul(.98).max(edge));
      // The last ligament is thin enough for light to reach both faces.
      // Match the flight shader across the release tick without changing
      // the transmission of a plate that stays attached.
      const tear=smoothstep(-.029,0,age.sub(attribute('detach','float')));
      m.colorNode=mix(bonded,m.colorNode,tear);
    }
    if(room){
      const glimmer=sun.mul(.88).add(sunBack.mul(.34)).mul(occluded.oneMinus());
      const gain=study?room.light.mul(study.clear.add(study.film.mul(.83)).oneMinus()):room.light;
      m.colorNode=m.colorNode.mul(vec3(1,.98,.95).mul(gain.mul(.16)).add(1))
        .add(fromWindow(vec3(1,.79,.47)).mul(glimmer).mul(room.light));
      // As a free curved plate turns, the edge facing the window lights
      // up just before the broad face. Keep the long path ruby coloured.
      if(!hinged){
        const rim=lipReturn.pow(3).mul(shoulder).mul(gain)
          .mul(occluded.oneMinus()).mul(fine.oneMinus());
        m.colorNode=m.colorNode.add((study?study.flat(incident):incident).mul(fromWindow(vec3(1,.58,.21))).mul(rim).mul(.76));
      }
    }
    if(!hinged){
      const separation=d.z.mul(pupil.w);
      m.opacityNode=smoothstep(.22,.59,separation).mul(aperture).oneMinus();
      // A distant red glint loses contrast in the sunlit room. Keep
      // the close pane saturated, including where it crosses the fruit.
      if(room){
        const distant=smoothstep(.19,.79,separation.negate()).mul(room.air);
        const haze=vec3(.96,.86,.75);
        m.colorNode=mix(m.colorNode,exposure?haze.mul(exposure.sky):haze,distant.mul(.24));
      }
    }
    m.transparent=true;m.depthWrite=true;m.blending=T.NoBlending;
    return m;
  }
  // The same shader covers front, back and broken edge via traceInfo.
  // Share one indexed pass per layer of a strike.
  const layers=Array.from({length:3},()=>face());
  const sorted=[],bins=new Map(),pool=[];
  function clearStack(){
    sorted.length=0;
    for(const bin of bins.values()){bin.length=0;pool.push(bin);}
    bins.clear();
  }
  function stack(items,rig,camera){
    clearStack();
    const cx=camera.position.x-rig.position.x,cy=camera.position.y-rig.position.y;
    const halfX=camera.right/camera.zoom,halfY=camera.top/camera.zoom;
    for(const item of items){
      const {mesh,chip,part}=item;
      if(!item.released||!chip||mesh.renderOrder<4)continue;
      const disk=item.screenDisk??={mesh,c:new T.Vector3(),r:part.radius,layer:0};
      disk.c.copy(chip.center).applyQuaternion(mesh.quaternion).add(mesh.position).applyQuaternion(rig.quaternion);
      // Keep every trajectory in world space. Cull only the visible
      // glass pass, with a full diameter of margin for the COM offset.
      if(camera.depthSlope){
        const z=disk.c.z+rig.position.z;
        // Do not sort large, behind-camera discs into thousands of bins.
        if((z-part.radius-camera.position.z+18)*camera.depthSlope>=.83){disk.outside=true;continue;}
        const s=magnification(camera,z);
        disk.c.x=cx+s*(disk.c.x-cx);disk.c.y=cy+s*(disk.c.y-cy);
        disk.r=part.radius*magnification(camera,z+part.radius);
      }else disk.r=part.radius;
      disk.outside=Math.abs(disk.c.x-cx)>halfX+disk.r*2||Math.abs(disk.c.y-cy)>halfY+disk.r*2;
      if(disk.outside)continue;
      disk.extent=part.radius*1.3;disk.layer=0;
      sorted.push(disk);
    }
    soft.frameBounds(sorted,camera,rig,aperture.value);
    sorted.sort((a,b)=>a.c.z-b.c.z);
    // Bounds in camera space. Two overlapping discs necessarily share
    // at least one bin, so depth order is identical to the all-pairs pass.
    for(const a of sorted){
      const x0=Math.floor(Math.max(cx-halfX,a.c.x-a.r)*9),x1=Math.floor(Math.min(cx+halfX,a.c.x+a.r)*9);
      const y0=Math.floor(Math.max(cy-halfY,a.c.y-a.r)*9),y1=Math.floor(Math.min(cy+halfY,a.c.y+a.r)*9);
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const key=y*8192+x;
        let bin=bins.get(key);
        if(!bin){bin=pool.pop()??[];bins.set(key,bin);}
        if(a.layer<2)for(const b of bin){
          const u=a.c.x-b.c.x,v=a.c.y-b.c.y,r=a.r+b.r;
          if(u*u+v*v<r*r)a.layer=Math.min(2,Math.max(a.layer,b.layer+1));
          if(a.layer===2)break;
        }
        bin.push(a);
      }
      a.mesh.renderOrder=4+a.layer;a.mesh.material=layers[a.layer];
    }
  }
  const raised=face(true);
  return {soft,aperture,build:tree.build,rewind:tree.rewind,map:tree.map,layers,poses,raised,age,stack,clearStack,deflection,daylight,resize(camera,rig,floor,loc,fruit){
    pupil.value.set(camera.position.x,camera.position.y,camera.position.z-18,camera.depthSlope??0);
    daylight.value.copy(sunRay).negate().applyQuaternion(rig.quaternion);
    fruit.updateWorldMatrix(true,false);
    fruitPose.value.copy(fruit.matrixWorld);
    const up=new T.Vector3(0,1,0).applyQuaternion(rig.quaternion);
    plane.value.set(up.x,up.y,up.z,floor+up.dot(rig.position));
    apple.value.copy(loc);
    scale.value.set(1/(camera.right-camera.left),-1/(camera.top-camera.bottom)).multiplyScalar(camera.zoom);
  }};
}
