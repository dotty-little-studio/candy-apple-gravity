import {noise} from './sugar-noise.js';
import {study} from './colors/pigment.js';
import {coatDepth} from '../coated/flow.js';
import {airCells,airResponse} from '../coated/air.js';
import {spreadOnTray} from '../coated/pool.js';
import * as T from 'three/webgpu';
import { vec2,vec3,vec4,float,dFdx,dFdy,normalWorld as N,positionLocal as P,
   smoothstep as step, mix, reflect, texture, exp, abs, pow, uniform, normalize, cameraWorldMatrix } from 'three/tsl';


const tau = Math.PI*2;
const bell = x => Math.exp(-x*x);
import {appleShape} from '../fruit/shape.js';
function smooth(g){
  g.computeVertexNormals();
  // Stitch the UV seam after sculpting.
  const n=g.attributes.normal;
  for(let j=0;j<=192;j++){
    const i=j*257, v=new T.Vector3().fromBufferAttribute(n,i).add(new T.Vector3().fromBufferAttribute(n,i+256)).normalize();
    for(const k of [i,i+256]) n.setXYZ(k,v.x,v.y,v.z);
  }
  for(let i=0;i<=256;i++){
    n.setXYZ(i,0,1,0);
    n.setXYZ(192*257+i,0,-1,0);
  }
  return g;
}

function inclusions(random){
  const c=document.createElement('canvas');
  c.width=4096; c.height=2048;
  const g=c.getContext('2d');
  g.fillStyle='black'; g.fillRect(0,0,c.width,c.height);
  // Red stores a bubble dome, green its dark refracting border.
  // Tile across the meridian and compensate for the UV compression.
  function bubble(x,y,r,weight){
    const width=r/Math.max(.42,Math.sin(Math.PI*y/c.height));
    g.save(); g.translate(x,y); g.scale(width,r);
    const grad=g.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,'#ff3000');grad.addColorStop(.59,'#bc4300');
    grad.addColorStop(.84,'#57fa00');grad.addColorStop(1,'#00000000');
    g.globalAlpha=weight; g.fillStyle=grad; g.fillRect(-1,-1,2,2);
    g.restore();
    if(x<width&&x>=0)bubble(x+c.width,y,r,weight);
    if(x>c.width-width&&x<c.width)bubble(x-c.width,y,r,weight);
  }
  for(let i=0;i<9200;i++){
    const x=random()*c.width,y=random()*c.height;
    if(random()>Math.sin(Math.PI*y/c.height))continue;
    bubble(x,y,1.1+random()**3*3.6,.45+.54*random());
  }
  const map=new T.CanvasTexture(c);
  map.wrapS=T.RepeatWrapping;
  return map;
}
const gauss = x => exp(x.mul(x).negate());
const patch = (v,x,y,w,h) => {
  const q=v.sub(vec2(x,y)).div(vec2(w,h));
  return exp(q.dot(q).negate());
};
const strip=(x,w,b)=>step(w,w+b,abs(x)).oneMinus();
function material(rgb){
  const m=new T.MeshBasicNodeMaterial();
  m.colorNode=pow(rgb.max(0),2.2);
  return m;
}

import { attribute, texture3D, refract, modelWorldMatrixInverse as inverse, modelWorldMatrix as world, Fn, If, Discard, uv } from 'three/tsl';
import { distanceVolume, extent, band } from '../layers/field.js';

function coat(inner,mm){
  const g=inner.clone();
  const p=g.attributes.position, n=g.attributes.normal;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const r=Math.hypot(x,z);
    const angle=Math.PI-(i%257)*Math.PI/128;
    const t=coatDepth(x,y,z,angle,mm);
    const meniscus=y>.4 ? .027*bell((r-.041)/.042) : 0;
    p.setXYZ(i,x+t*n.getX(i),y+t*n.getY(i)+meniscus,z+t*n.getZ(i));
  }
  // Corresponding vertices measure the film only above the rolled foot.
  const source=inner.attributes.position;
  const depths=new Float32Array(p.count);
  for(let i=0;i<149*257;i++){
    depths[i]=38*Math.hypot(p.getX(i)-source.getX(i),p.getY(i)-source.getY(i),p.getZ(i)-source.getZ(i));
  }
  g.setAttribute('filmMM',new T.BufferAttribute(depths,1));
  // Keep the original pooled foot independent of the film on the apple.
  spreadOnTray(g,2.15);
  smooth(g);
  return g;
}

const light=normalize(vec3(-.86,.52,.36));
// The bare fruit and the ray hitting it through sugar share these local
// coordinates. Wrap the streaks around the stem axis without a UV seam.
const fruitColour=Fn(([green,p,moss,pores,fleck])=>{
  const colour=green.toVar();
  If(study.redApple.greaterThan(.5),()=>{
    const radial=vec2(p.x.sub(p.y.sub(.535).mul(.026)),p.z.div(.979));
    const radius=radial.length(),side=radial.div(radius.max(.035));
    const height=p.y.mul(float(1).sub(radius.mul(.35)));
    const bend=noise(p.mul(vec3(5,2.2,5))).mul(.039);
    const arc=side.add(vec2(side.y.negate(),side.x).mul(bend));
    const wash=noise(vec3(arc.mul(13),height.mul(2.8)));
    const streak=noise(vec3(arc.mul(47),height.mul(4.7)));
    const striae=noise(vec3(arc.mul(108),height.mul(10)));
    const shafts=wash.mul(.45).add(streak.mul(.56)).add(striae.mul(.22));
    // A pale ground shows through the blush on one cheek and towards
    // the blossom. Keep the shoulder rich in red with broken fine lines.
    const blush=p.y.mul(.17).sub(p.x.mul(.11)).add(moss.mul(1.51)).add(.67);
    const stripes=step(.28,.92,radius.sub(moss)).mul(.32).add(.21);
    const pigment=blush.add(shafts.mul(stripes)).clamp();
    const vermilion=mix(vec3(.97,.61,.22),vec3(.87,.145,.114),step(.04,.6,pigment));
    const skin=mix(vermilion,vec3(.60,.028,.127),step(.38,1.13,pigment));
    const russet=radius.add(moss.mul(.32)).add(shafts.mul(.115)).add(fleck);
    const shoulder=step(.49,.61,p.y).mul(step(.13,.365,russet).oneMinus());
    const base=step(.55,.74,p.y.negate()).mul(step(.14,.39,russet).oneMinus());
    const ground=mix(skin,vec3(.88,.688,.263),shoulder.add(base.mul(.66)));
    // Cream lenticels with softer, muted halos. The surrounding wax
    // catches the scene light separately from highlights on the shell.
    const dot=step(.463,.63,pores);
    const halo=step(.29,.475,pores).mul(.10);
    const grain=fleck.mul(2.3).add(striae.mul(.032)).add(pores.mul(.047));
    colour.assign(mix(ground.add(grain),vec3(.998,.86,.62),dot.mul(.68).add(halo)));
  }).ElseIf(study.yellowApple.greaterThan(.5),()=>{
    // Shinano Gold has an unstriped yellow wash. The cooler ground
    // remains visible in the stem well and close to the blossom.
    const radius=p.xz.length().add(moss.mul(.32)).add(fleck);
    const well=step(.44,.67,p.y.abs()).mul(step(.1,.42,radius).oneMinus());
    const patch=noise(p.mul(3.6));
    const ripe=patch.mul(.37).add(moss.mul(1.2)).add(.67).sub(p.y.mul(.13)).clamp();
    const yellow=mix(vec3(.984,.935,.606),vec3(1.035,.868,.305),ripe);
    const skin=mix(yellow,vec3(.796,.789,.378),well.mul(.78));
    // The surface cuts through tiny jittered spheres at varying depths.
    // Keep each sphere inside its cell so the lenticels cannot join up.
    const grid=p.mul(17.8);
    const seed=grid.floor().mul(vec3(.1031,.103,.0973)).fract();
    const hash=seed.add(seed.dot(seed.yxz.add(33.33)));
    const centre=hash.xxy.add(hash.yxx).mul(hash.zyx).fract().mul(.681).add(.1595);
    const dist=grid.fract().sub(centre).length();
    const core=step(.045,.125,dist).oneMinus();
    const rim=step(.078,.159,dist).oneMinus();
    const speckle=rim.mul(.136).add(core.mul(.49)).mul(patch.mul(.25).add(.89));
    const grain=fleck.mul(1.34).add(pores.mul(.024));
    colour.assign(mix(skin.add(grain),vec3(.594,.365,.123),speckle));
  });
  return colour;
});
function peel(p,n){
  const V=cameraWorldMatrix[2].xyz;
  const L=normalize(vec3(-.76,.89,.63));
  const moss=noise(p.mul(vec3(6,3,6))).mul(.21).add(noise(p.mul(vec3(34,8,34))).mul(.066));
  const pores=noise(p.mul(68));
  const specks=step(.435,.595,pores);
  const yellow=moss.add(p.y.mul(.15)).add(.42).clamp();
  const albedo=mix(vec3(.52,.664,.134),vec3(.935,.828,.252),yellow)
    .add(noise(p.mul(143)).mul(.037)).add(specks.mul(vec3(.235,.153,.095)))
    .sub(step(.59,.73,pores).mul(.29));
  const cavity=gauss(p.xz.length().div(.221)).mul(step(.36,.64,p.y.abs()));
  const light=n.dot(L).mul(.5).add(.5).clamp();
  const radius=p.xz.length();
  const fleck=noise(p.mul(109)).mul(.016).add(noise(p.mul(37)).mul(.02));
  const stain=step(.38,.5,p.y).mul(step(.038,.177,radius.add(fleck)).oneMinus());
  const scar=mix(vec3(.32,.15,.036),vec3(.73,.492,.19),step(.024,.064,radius.add(fleck)));
  const skin=study?fruitColour(albedo,p,moss,pores,fleck):albedo;
  const lambert=light.pow(1.62).mul(.93).add(.31);
  const lit=study?mix(lambert,light.mul(.616).add(.495),study.yellowApple):lambert;
  const diffuse=mix(skin,scar,stain).mul(lit).mul(cavity.mul(.71).oneMinus());
  const h=n.dot(normalize(V.add(L))).clamp();
  const sheen=h.pow(27).mul(.087).add(h.pow(120).mul(.22))
    .mul(noise(p.mul(111)).mul(.45).add(.84)).add(n.dot(V).clamp().oneMinus().pow(4).mul(.083));
  return mix(diffuse,vec3(1.17,1.12,1.04),sheen);
}

function sample(field,p){
  return texture3D(field,p.div(extent).add(.5)).level(0).mul(2).sub(1);
}
// Newton steps on the interpolated distance field. Both the ray direction
// and the lookup coordinates are in the rotating apple's local frame.
function trace(field,start,dir,sign){
  const length=float(0).toVar();
  for(let i=0;i<4;i++){
    const hit=sample(field,start.add(dir.mul(length))).toVar();
    const slope=hit.xyz.dot(dir).mul(sign).max(.43);
    length.assign(length.sub(hit.w.mul(sign*band).div(slope)).clamp(0,.19));
  }
  return length;
}

// Blend the two sides of each crossing over one voxel. The normal
// accumulates only on sugar exits, never on fruit hits.
function traceSugar(fruitField,shellField,start,direction,count,active){
    const travel=float(count*.02).toVar(),exitWeight=float(0).toVar();
    const backNormal=vec3(0).toVar();
    If(active,()=>{
      const remaining=float(1).toVar();
      for(let i=1;i<=count;i++){
        const t=i*.02;
        const q=start.add(direction.mul(t)).toVar();
        const apple=sample(fruitField,q).toVar();
        const glass=sample(shellField,q).toVar();
        const valid=step(.5,.88,apple.xyz.length()).mul(step(1.21,1.58,apple.xyz.length()).oneMinus());
        const fruitHit=step(-.011,.011,apple.w.mul(-band)).mul(valid);
        const escape=step(-.009,.009,glass.w.mul(band));
        const passed=remaining.mul(fruitHit.oneMinus()).mul(escape).toVar();
        const weight=remaining.mul(fruitHit).add(passed).toVar();
        travel.addAssign(weight.mul(t-.01-count*.02));
        exitWeight.addAssign(passed);
        backNormal.addAssign(glass.xyz.mul(passed));
        remaining.subAssign(weight);
      }
    });
    return {travel,exitWeight,normal:normalize(backNormal.add(.00001))};
}

// Art-directed absorption per mm, shared by the coating and the free shards.
export const absorb=(mm,dye)=>study?study.absorb(vec3(-.086,-1.42,-.77),mm.mul(dye)):
  exp(vec3(-.086,-1.42,-.77).mul(mm).mul(dye).min(0));
const syrup=(r,g,b)=>study?study.dyed(vec3(r,g,b)):vec3(r,g,b);
function candy(ctx,fruitField,shellField,ior,cut,dye){
  const bubbles=inclusions(ctx.random),air=airCells(ctx.random);
  const shade=Fn(()=>{
    If(cut.equal(0).and(uv().x.greaterThan(.25)).and(uv().x.lessThan(.75)),()=>Discard());
    const V=cameraWorldMatrix[2].xyz;
    // Long flow marks run down the sugar, becoming shallow on the tray.
    // Keep the perturbation fixed to the object when it turns.
    const film=P.mul(vec3(17,5,17));
    const roughPatch=step(-.43,.45,noise(P.mul(3.5))).mul(.044).add(.012);
    const waviness=vec3(noise(film),noise(P.mul(6)),noise(film.add(4.7)))
      .mul(roughPatch).add(vec3(noise(P.mul(26)),noise(P.mul(34)),noise(P.mul(31))).mul(.005));
    const waves=waviness.mul(step(.74,.89,P.y.negate()).mul(.75).add(1))
      .mul(step(172,178,uv().y.oneMinus().mul(192)).mul(.84).oneMinus());
    const n=normalize(N.add(world.mul(vec4(waves,0)).xyz));
    const R=reflect(V.negate(),n);
    const facing=n.dot(V).clamp();
    const L=n.dot(light).mul(.5).add(.5).clamp();
    const eta=float(1).div(ior);
    const viewRay=refract(V.negate(),n,eta).transformDirection(inverse);
    const distance=trace(fruitField,P,viewRay,-1);
    const skin=P.add(viewRay.mul(distance)).toVar();
    const skinNormal=sample(fruitField,skin).xyz.transformDirection(world);
    // Reverse the incoming solar path, refining its surface normal once.
    const sunDir=mix(n,light,step(0,.12,n.dot(light))).normalize();
    const outward=normal=>refract(sunDir.negate(),normal,eta).negate().transformDirection(inverse);
    const first=outward(n);
    const entry=skin.add(first.mul(trace(shellField,skin,first,1)));
    const incoming=outward(sample(shellField,entry).xyz.transformDirection(world));
    const direct=trace(shellField,skin,incoming,1);
    const thickness=sample(fruitField,P).w.mul(band).max(0);
    const path=distance.add(mix(thickness,direct,step(.02,.35,n.dot(light)))).mul(38);
    // Diffuse light from the peel returns over a wider cone than the
    // single transmitted view of a free shard.
    const pigment=absorb(study?path.mul(study.amber.mul(.24).add(1)):path,dye);
    const transmission=peel(skin,skinNormal).max(0).pow(2.2).mul(pigment);
    const scatter=(study?study.scatter:vec3(.33,.00026,.004)).mul(exp(path.mul(-.55)).oneMinus())
      .mul(L.pow(1.65).add(.17));
    // The tray stays flat. Absorption follows the refracted distance to
    // the actual five-lobed fruit, including its recessed blossom end.
    const row=uv().y.oneMinus().mul(192);
    const pool=step(149,162,row);
    const footprint=step(171,178,row);
    // Trace through the flared part in object space. The first crossing
    // is either the apple or the other side of the sugar-air interface.
    const {travel,exitWeight,normal:farN}=traceSugar(
      fruitField,shellField,P,viewRay,16,row.greaterThan(148));
    const hit=P.add(viewRay.mul(travel)).toVar();
    const peelN=normalize(sample(fruitField,hit).xyz.add(.0001)).transformDirection(world);
    const peelLight=peelN.dot(light).mul(.28).add(.72);
    const flesh=peel(hit,peelN).mul(.45).add(syrup(.62,.085,.04)).mul(peelLight);
    const cosine=viewRay.dot(farN).clamp();
    const critical=ior.pow2().mul(cosine.pow2().oneMinus());
    const escapeLight=step(.77,1.16,critical).oneMinus();
    const outgoing=refract(viewRay,farN.negate(),ior);
    // Exiting rays that head back into the apple see a dark red
    // background. Only unoccluded rays pick up the white room.
    const away=normalize(hit.add(vec3(.037,0,0))).dot(outgoing);
    const visible=step(-.78,-.34,away);
    const skyLight=world.mul(vec4(outgoing,0)).y.mul(.39).add(.79)
      .mul(visible.mul(.73).add(.27));
    const reflectedRay=reflect(viewRay,farN);
    // A second crossing determines what is visible in the rolled rim.
    const reflected=traceSugar(fruitField,shellField,hit,reflectedRay,11,
      exitWeight.greaterThan(.001));
    const returnPoint=hit.add(reflectedRay.mul(reflected.travel));
    const returnN=normalize(sample(fruitField,returnPoint).xyz.add(.0001)).transformDirection(world);
    const returnLight=returnN.dot(light).mul(.37).add(.63);
    const returnCos=reflectedRay.dot(reflected.normal).clamp();
    const returnCritical=ior.pow2().mul(returnCos.pow2().oneMinus());
    const escapeAgain=step(.84,1.07,returnCritical).oneMinus();
    const through=refract(reflectedRay,reflected.normal.negate(),ior);
    const skyRay=world.mul(vec4(through,0)).xyz;
    const glint=gauss(skyRay.dot(light).sub(1).div(.046));
    const room=vec3(1.12,.97,.86).mul(skyRay.y.mul(.36).add(.91).add(glint.mul(1.7)));
    const reflectedColor=mix(syrup(.87,.11,.055).mul(returnLight),
      mix(syrup(.46,.02,.03),room,escapeAgain),reflected.exitWeight)
      .mul(absorb(reflected.travel.mul(38),dye));
    const back=mix(reflectedColor,vec3(1.04,.79,.74).mul(skyLight),escapeLight);
    const attenuation=absorb(travel.mul(38),dye);
    const ruby=mix(flesh,back,exitWeight).mul(attenuation).add(syrup(.099,.002,.017));
    // Grazing light reveals sugar flow left by lifting the candy off the tray.
    const streak=noise(P.xz.mul(vec2(46,9))).mul(.029).add(noise(P.mul(28)).mul(.034));
    const wash=gauss(facing.sub(.28).div(.24)).mul(footprint)
      .mul(P.transformDirection(world).y.mul(-.47).add(.42).add(streak).clamp());
    const tray=(study?mix(ruby,vec3(.895,.86,.82).mul(skyLight),study.clear.add(study.film).mul(.47)):ruby)
      .add(vec3(.52,.4,.39).mul(wash));
    // Thicker runs absorb more of the returning diffuse light as well.
    const diffuse=scatter.mul(exp(thickness.mul(-5.8).add(.28)));
    // Keep peel detail visible through transparent blue. The deeper runs
    // lose more yellow, and light returned by the peel colours the blue fill.
    const backing=study?mix(1,transmission.g.mul(2.7).add(.59).min(1.55),study.azure):null;
    const body=transmission.add(study?diffuse.mul(backing):diffuse).pow(1/2.2);
    const base=mix(body,tray,pool);
    const airHit=airResponse(air,P,viewRay,mix(distance,travel,pool),light);
    const edge=facing.add(noise(P.mul(17)).mul(.008));
    const rim=gauss(edge.sub(.18).div(.042)).mul(1.04)
      .add(gauss(edge.sub(.26).div(.019)).mul(.22))
      .add(gauss(edge.sub(.36).div(.072)).mul(.22))
      .mul(L.mul(.85).add(.42)).mul(noise(P.mul(12)).mul(.6).add(.86));
    // Avoid stretching the spherical UVs into spokes on the flat underside.
    const planar=texture(bubbles,P.xz.mul(vec2(.159,.318)).add(.5)).rgb;
    const dots=mix(texture(bubbles).rgb,planar,step(170,178,row));
    // A screen-space slope gives each cavity a light-facing crescent.
    const slope=vec2(dFdx(dots.r),dFdy(dots.r));
    const sparkle=slope.dot(vec2(.83,.56)).max(0).mul(dots.g.add(.25));
    const occlusion=dots.g.mul(.56).add(dots.r.mul(.19)).clamp();
    const coating=base.mul(occlusion.oneMinus()).mul(airHit.x.oneMinus()).mul(.98).mul(gauss(edge.sub(.31).div(.15)).mul(.33).oneMinus()).add(syrup(.68,.095,.095).mul(rim).mul(step(145,155,row).mul(.93).oneMinus()))
      .add(vec3(1,.75,.66).mul(airHit.y))
      .add(vec3(1,.82,.67).mul(sparkle).mul(L.mul(1.21).add(.34)));
  // Broad paired daylight reflections. Evaluate in reflection space so
  // both edges break up naturally as the coating rotates.
  // Parallax of nearby windows across the flat footprint. A distant
  // environment alone would illuminate the entire face in one frame.
  const localOffset=world.mul(vec4(P,0)).xyz;
  const W=normalize(R.add(localOffset.mul(.36)));
  const u=W.x.add(W.y.mul(.28)),v=W.y.sub(W.x.mul(.25));
  const paneLeft=strip(u.add(.555),.166,.026).mul(strip(v.sub(.35),.184,.035));
  const paneRight=strip(u.add(.174),.18,.021).mul(strip(v.sub(.43),.257,.026));
  const windowLight=paneLeft.mul(.89).add(paneRight).mul(step(.31,.62,W.z))
    .mul(gauss(v.sub(.38).div(.49)).mul(.42).add(.56));
  const sky=strip(R.y.sub(.37),.4,.16).mul(gauss(R.x.sub(.94).div(.09)))
    .mul(gauss(R.z.add(.02).div(.27))).mul(.23);
  const sun=R.sub(normalize(vec3(-.52,.72,-.47))).length();
  const flare=R.sub(normalize(vec3(-.52,.72,-.47)));
  const star=gauss(flare.x.div(.004)).add(gauss(flare.y.div(.004))).mul(gauss(sun.div(.108)));
  const gleam=star.mul(.69).add(gauss(sun.div(.05)).mul(.4)).add(gauss(sun.div(.021)).mul(2).add(gauss(sun.div(.13)).mul(.36)));
  const slit=strip(W.y.sub(.11),.28,.083).mul(gauss(W.x.sub(.79).div(.053)))
    .mul(step(.19,.54,W.z)).mul(pool).mul(.63);
  const kicker=gauss(W.x.sub(.864).div(.065)).mul(gauss(W.y.sub(.105).div(.27)))
    .mul(step(.05,.32,R.z)).mul(.48);
  // Tall side opening picked up by the narrow runs near the silhouette.
  const sideWindow=gauss(R.x.sub(.74).div(.046)).mul(gauss(R.y.sub(.08).div(.49)))
    .mul(step(.24,.52,R.z.negate())).mul(.31);
  const panel=sideWindow.add(kicker).add(slit).add(patch(R.xy,.32,.24,.43,.43).mul(.083).mul(step(.42,.86,R.z)));
  const bounce=patch(R.xy,.72,-.58,.28,.20).mul(.099);
  const f0=ior.sub(1).div(ior.add(1)).pow2();
  const f=f0.add(f0.oneMinus().mul(facing.oneMinus().pow(5)));
  const contact=pool;
  const fresnel=f.pow(2).mul(.91).mul(contact.mul(.66).oneMinus());
  // In contact with the peel the sugar has no air gap behind it. Keep a
  // weak coloured reflection, strongest in the shoulder and rolled rim.
  const exposed=study?facing.oneMinus().pow2().mul(.42).add(.207).add(pool.mul(.135)):null;
  const coatingSheen=study?.sheen(facing).mul(exposed);
  const skyReturn=study?gauss(R.y.sub(.74).div(.245)).mul(.79)
    .add(facing.oneMinus().pow2().mul(.54)).add(.044).mul(footprint.mul(.68).oneMinus()):null;
  const sugar=study?coating.mul(coatingSheen.oneMinus().pow(.46)).add(coatingSheen.mul(skyReturn)):coating;
  // The front of a bubble and the window reflect white light before it
  // enters the dye. Keep the same cells, location and random sequence.
  const sparkleReturn=study?study.azure.add(study.amber).mul(windowLight.pow(3).mul(.26)
    .add(airHit.y.mul(.66)).add(sparkle.mul(.35)))
    .add(study.amber.mul(windowLight.pow(4)).mul(.83)):0;
  return sugar.mul(f.oneMinus().sqrt()).add(vec3(1,.95,.93).mul(windowLight.mul(.97).add(panel).add(gleam).add(sparkleReturn).mul(footprint.mul(.63).oneMinus())).mul(f.mul(16).sqrt()))
    .add(vec3(.94,.99,1.13).mul(sky.add(bounce).mul(footprint.mul(.68).oneMinus()).add(fresnel)))
    .add(syrup(.026,.002,.001).mul(contact));
  });
  return material(shade());
}

// The rim doubles back on itself. Triangulate the meridian instead of
// joining matching row numbers, which would cross the air above the lip.
function sectionMesh(inner,outer){
  const vertices=[], indices=[];
  for(const col of [64,192]){
    const contour=[],offset=vertices.length/3;
    for(const g of [inner,outer]){
      const p=g.attributes.position;
      for(let j=0;j<=192;j++){
        const i=257*(g===inner?j:192-j)+col;
        vertices.push(p.getX(i),p.getY(i),p.getZ(i));
        contour.push(new T.Vector2(p.getZ(i),p.getY(i)));
      }
    }
    for(const face of T.ShapeUtils.triangulateShape(contour,[])){
      for(const i of face)indices.push(offset+i);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const m=material(vec3(.91,.16,.043).add(noise(P.mul(125)).mul(.11)));
  m.side=T.DoubleSide;
  return new T.Mesh(g,m);
}

function bamboo(){
  const grain=noise(P.mul(vec3(440,2,440))).mul(.085).add(noise(P.mul(vec3(890,6,890))).mul(.048));
  const light=N.dot(vec3(-.89,.26,.36)).mul(.5).add(.5);
  return material(mix(vec3(.48,.24,.105),vec3(1.07,.928,.751),light).add(grain)
    .mul(step(-.73,-.57,P.y).mul(.61).add(.39)));
}

function wall(offset){
  const p=P.xy;
  const band=strip(p.y.add(p.x.mul(.67)).sub(.18),.68,.41);
  const grain=noise(p.mul(91)).mul(.012).add(noise(p.mul(296)).mul(.014));
  const plaster=vec3(.863,.827,.805).add(grain).add(vec3(.142,.111,.063).mul(band))
    .add(gauss(p.x.add(1).div(1.6)).mul(.023));
  const q=p.sub(offset).sub(vec2(1.13,-1.52));
  const arc=q.y.sub(q.x.mul(q.x).mul(1.7)).sub(q.x.mul(.43)).add(noise(q.mul(14)).mul(.009));
  const glow=patch(q,0,0,.45,.28);
  return material(plaster.add(vec3(.19,.032,.013).mul(glow))
    .add(vec3(.36,.235,.19).mul(gauss(arc.div(.007)).mul(glow).mul(noise(q.mul(11)).add(.38)))));
}

export {coat,sectionMesh,material};
export function createApple(ctx){
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-2,2,2,-2,.1,40);
  camera.position.z=18;
  const fruit=new T.Group(), offset=uniform(new T.Vector2());
  const backdrop=new T.Mesh(new T.PlaneGeometry(80,80),wall(offset));
  backdrop.position.z=-3;
  scene.add(fruit,backdrop);
  const stick=new T.Mesh(new T.CapsuleGeometry(.04,1.572,12,48),bamboo());
  stick.position.y=1.26;
  
  const url=new URLSearchParams(location.search);
  const mm=T.MathUtils.clamp(Number(url.get('film')??ctx.set.mm)||1,.65,2.15);
  const dye=uniform(T.MathUtils.clamp(Number(url.get('dye')??ctx.set.dye)||1.45,.15,3));
  const ior=uniform(Math.min(1.7,Math.max(1.3,ctx.set.ior??1.5))),cut=uniform(ctx.set.cut??2);
  study?.mount(ior,ctx.set.capture&&ctx.set.compareBlues);
  const inner=appleShape(1),outer=coat(inner,mm);
  stick.position.x=inner.attributes.position.getX(0);
  const apple=new T.Mesh(inner,material(peel(P,N)));
  const shellField=distanceVolume(outer);
  const shell=new T.Mesh(outer,candy(ctx,distanceVolume(inner),shellField,ior,cut,dye));
  return {scene,camera,fruit,offset,stick,apple,shell,inner,outer,shellField,mm,ior,cut,dye};
}
