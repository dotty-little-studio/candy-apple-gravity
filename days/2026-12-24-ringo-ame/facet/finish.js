import {noise} from './sugar-noise.js';
import {study} from './colors/pigment.js';
import * as T from 'three/webgpu';
import {mix,float,attribute,texture,uv,vec3,normalWorld as N,positionLocal as P,abs} from 'three/tsl';
import {fractureDust} from './frost.js';
import {material,absorb} from './model.js';
import {arc} from './cut.js';
export function finish(apple,shell,dye){
  const light=N.dot(vec3(-.62,.75,.22)).mul(.5).add(.5);
  const glint=abs(N.z).oneMinus().pow(5).add(noise(P.mul(84)).mul(.1));
  const bevel=abs(uv().y.sub(.5)).mul(2).pow(15);
  const reflection=N.dot(vec3(-.26,.3,.917)).abs().pow(35);
  const tint=absorb(attribute('filmMM','float'),dye).pow(1/2.2);
  const edge=material(tint.mul(light.pow(2).mul(.67).add(.27))
    .add(vec3(1,.71,.63).mul(glint.mul(.64).add(light.pow(13)).add(bevel.mul(.47)).add(reflection))));
  const {mist,grain,glints}=fractureDust(float(1));
  const white=vec3(1,.81,.72).mul(light.mul(.33).add(.61).add(grain.mul(.26)));
  edge.colorNode=mix(edge.colorNode,white,mist.mul(.89)).add(glints.mul(.52));
  const inside=material(tint.mul(light.mul(.51).add(.39))
    .add(vec3(.94,.78,.69).mul(glint.add(reflection))));
  // Contact darkening on uncovered skin. Draw from the actual rest boundary
  // in the fruit's original UV chart, leaving the fruit geometry untouched.
  const mask=document.createElement('canvas');
  mask.width=1024;mask.height=768;
  const g=mask.getContext('2d');
  g.fillRect(0,0,mask.width,mask.height);
  const shadow=new T.CanvasTexture(mask);
  shadow.wrapS=T.RepeatWrapping;
  const cleanPeel=apple.material.colorNode;
  // Contact only occludes ambient light. Keep the exposed skin independent
  // of the dye. Transmitted sunlight from moving sugar is added in prism.js.
  apple.material.colorNode=cleanPeel.mul(texture(shadow).r.mul(.24).oneMinus());
  function shadowPath(net,part){
    const path=new Path2D();
    // Secondary cuts retain barycentric sources, not the original chart.
    // Follow those same coordinates across the wrap at the back of the fruit.
    function chart(id){
      const node=net.nodes.get(id);
      if(node?.x!=null)return node;
      const src=node?.src??[[id,1]],col=src[0][0]%257;
      let x=(col-74)*Math.PI/128,y=0;
      for(const [k,w] of src){
        x+=w*arc((k%257-col)*Math.PI/128);
        y+=w*(85-Math.floor(k/257))*.017;
      }
      return {x,y};
    }
    const live=net.strip?new Set(net.held.map(p=>p.zone)):null;
    for(const p of live?net.held:[part]){
      if(live&&!p.cover)continue;
      for(let i=0;i<p.boundary.length;i++){
        if(live&&live.has(p.cover[i]))continue;
        const [s,t]=p.boundary[i],a=chart(s),b=chart(t);
        const x=((a.x*128/Math.PI+74)%256+256)%256,u=x+arc(b.x-a.x)*128/Math.PI;
        const y=85-a.y/.017,v=85-b.y/.017;
        const line=d=>{path.moveTo((x+d)*4,y*4);path.lineTo((u+d)*4,v*4);};
        line(0);
        if(x<9)line(256);
        if(x>247)line(-256);
      }
    }
    return path;
  }
  function contact(path){
    g.fillStyle='black';g.fillRect(0,0,mask.width,mask.height);
    g.lineCap='round';
    // At the equator three texels are about 0.7 mm. Each stroke straddles
    // the cut, so only half its width falls on the exposed side of the lip.
    for(const [width,alpha] of [[6,.15],[3,.46],[1.25,.8]]){
      g.lineWidth=width;
      g.strokeStyle='rgba(255,255,255,'+alpha+')';g.stroke(path);
    }
    shadow.needsUpdate=true;
  }
  // Rough slivers of candy left at the impact point scatter daylight.
  const powder=noise(P.mul(147)).mul(.54).add(.29).clamp().mul(light);
  const pane=N.dot(vec3(-.31,.34,.888).normalize()).max(0).pow(46);
  const scar=material(vec3(0));
  const path=attribute('filmMM','float').mul(float(2.08).sub(abs(N.z).mul(.58)));
  scar.colorNode=cleanPeel.mul(absorb(path,dye))
    .add(vec3(.21,.008,.003).mul(light)).add(vec3(.087,.021,.008).mul(powder))
    .add(vec3(.86,.54,.48).mul(reflection).add(pane.mul(.22)));
  const candy=[shell.material,inside,edge];
  const wall=(r,g,b)=>study?study.dyed(vec3(r,g,b)):vec3(r,g,b);
  const lip=material(tint.mul(wall(.47,.12,.12)).mul(light.add(.24)));
  lip.colorNode=lip.colorNode.add(white.mul(mist.mul(.3).add(glints.mul(.57)).add(reflection)));
  const thick=material(tint.mul(wall(.53,.21,.18)).mul(light.add(.16)));
  thick.colorNode=thick.colorNode.add(white.mul(mist.mul(.092).add(glints.mul(.21))))
    .add(wall(.75,.28,.19).mul(reflection.mul(.32)));
  if(study){
    // The underlying peel stays in its own colour space. Only tiny remnants
    // of sugar and the walls still attached to a cut receive the new tint.
    const powderLight=vec3(.21,.008,.003).mul(light).add(vec3(.087,.021,.008).mul(powder));
    scar.colorNode=cleanPeel.mul(study.flat(absorb(path,dye)))
      .add(study.cast(powderLight).mul(study.clear.add(study.film).mul(.91).oneMinus()))
      .add(vec3(.86,.54,.48).mul(reflection).add(pane.mul(.22)));
    // A newly exposed wall receives daylight from the gap. Let its
    // facets catch the complementary band while the cut remains in place.
    const band=study.sheen(abs(N.z));
    const glint=reflection.mul(.65).add(glints.mul(.37)).add(bevel.mul(.27));
    for(const m of [inside,edge,lip,thick]){
      const openness=m===inside ? .16 : .69;
      const filter=band.mul(openness);
      m.colorNode=study.flat(m.colorNode.mul(filter.oneMinus()).add(filter.mul(glint)));
    }
  }
  return {contact,shadowPath,candy,thick,held:[shell.material,inside,lip],rest:[scar,inside,edge]};
}
