// The live gallery and the six exposures share the same sources. Work upstream of the viewport
// sample in the glass shader. Never grade the transmitted image a second time.
import {Vector3} from 'three/webgpu';
import {Fn,If,attribute,uniform,vec3,normalWorld as N,smoothstep,mix} from 'three/tsl';

const settings={
  day:  {sky:[1,1,1],lamp:[1,1,1],fill:[1,1,1],key:[0,0,0],rim:[0,0,0]},
  dusk: {sky:[.50,.28,.31],lamp:[1.62,.68,.25],fill:[.45,.26,.33],key:[1.55,.57,.11],rim:[1.45,.42,.046]},
  dawn: {sky:[.60,.61,.82],lamp:[1.4,1.11,.73],fill:[.52,.48,.67],key:[1.36,.86,.42],rim:[1.38,.86,.35]},
  moon: {sky:[.124,.23,.46],lamp:[.77,1.17,1.70],fill:[.068,.105,.22],key:[.33,.55,.95],rim:[.22,.47,.92]}
};
const cycleSeconds=3;
const smooth=t=>t*t*(3-2*t);

export function lighting(){
  const xyz=()=>uniform(new Vector3());
  const sky=xyz(),lamp=xyz(),fill=xyz(),key=xyz(),rim=xyz();
  const day=uniform(1),moon=uniform(0),dawn=uniform(0);
  // The low opening is on the west wall at dusk, the east wall at dawn.
  // All motion comes from the same reversible clock as the room lights.
  const twilight=uniform(0),altitude=uniform(0),side=uniform(-1);
  const outside=uniform(0),sunVisible=uniform(0);
  // The plane already blends toward the background. Clear the window
  // from that background first, so two sets of sill shadows never linger.
  const reveal=.4;
  let opening=0,preview=null;
  function setOpening(open){
    opening=open;
    outside.value=smooth(Math.min(1,open/reveal));
    sunVisible.value=smooth(Math.max(0,(open-reveal)/(1-reveal)));
  }
  // A deliberate field change while paused previews the light without
  // advancing the floor. Keep that preview until the floor catches up.
  function changeRoom(free,held,clock){
    if(held||preview)preview={from:opening,to:Number(free),clock};
  }
  function followFloor(open,clock){
    if(preview){
      const {from,to,clock:start}=preview;
      const u=Math.min(1,Math.max(0,(clock-start)/.42));
      if(u===1&&open===to)preview=null;
      else open=from+(to-from)*smooth(u);
    }
    setOpening(open);
  }
  const grazing=xyz(),sunColour=xyz();
  // The window lights the rim indoors, but the solar disc cannot appear
  // in the peel, the attached coating or the reflection of a loose shard.
  const reflectedSun=sunColour.mul(sunVisible);
  const sources=Object.entries({sky,lamp,fill,key,rim}).map(([k,u])=>
    [u.value,...['day','dusk','moon','dawn'].map(id=>new Vector3(...settings[id][k]))]);
  const weights=new Vector3(1,0,0),start=new Vector3(),target=weights.clone();
  let since=null,choice='day',phase=0,journey=null;
  function apply(){
    const {x,y,z}=weights;
    for(const [value,sun,evening,night,morning] of sources)
      value.copy(sun).multiplyScalar(x).addScaledVector(dawn.value?morning:evening,y).addScaledVector(night,z);
    // The wall blends twilight / night first, then mixes in daylight.
    day.value=x;moon.value=y+z>0?z/(y+z):0;
    twilight.value=y;
    side.value=dawn.value?1:-1;
    altitude.value=(.5-phase)*.46;
    grazing.value.set(side.value*.85,(altitude.value-.095)*1.55,-.52).normalize();
    if(dawn.value)sunColour.value.set(1,.72,.38);
    else sunColour.value.set(1,.39,.086);
    sunColour.value.multiplyScalar(y);
  }
  // Keep direct presets and timed crossfades available to the capture tools.
  function select(name,clock){
    if(!['day','dusk','moon'].includes(name))throw Error('Unknown light '+name);
    if(Number.isFinite(clock)&&choice===name)return;
    journey=null;dawn.value=0;
    start.copy(weights);
    target.set(+(name==='day'),+(name==='dusk'),+(name==='moon'));
    choice=name;
    since=Number.isFinite(clock)?clock:null;
    if(since===null){weights.copy(target);phase=target.y*.5+target.z;apply();}
  }
  function toggle(clock){
    const to=choice==='moon'?0:1;
    const name=to?'moon':'day';
    if(!Number.isFinite(clock)||phase===to){select(name);return;}
    // Pick the horizon only on departure. Reversing retraces the same sky,
    // even across the halfway point or after several taps on one frame.
    const turning=phase>0&&phase<1;
    if(!turning)dawn.value=phase;
    const duration=cycleSeconds*Math.abs(to-phase);
    journey={from:phase,to,duration,ramp:turning?Math.min(.4,.12/duration):0};
    choice=name;since=clock;
  }
  function update(clock){
    if(since===null)return;
    const elapsed=Math.max(0,clock-since);
    if(journey){
      const {from,to,duration,ramp}=journey;
      if(elapsed>=duration-1e-9){select(choice);return;}
      // Ease back into motion for the first 120 ms of a reversal. Short
      // returns still take only the fraction of the crossing already covered.
      const u=elapsed/duration;
      const t=(u<ramp?u*u/(2*ramp):u-ramp*.5)/(1-ramp*.5);
      phase=from+(to-from)*t;
      const sun=smooth(Math.max(0,1-2*phase)),night=smooth(Math.max(0,2*phase-1));
      weights.set(sun,1-sun-night,night);
    }else{
      const u=elapsed/.72;
      if(u>=1){weights.copy(target);since=null;}
      else weights.lerpVectors(start,target,smooth(u));
      phase=weights.y*.5+weights.z;
    }
    apply();
  }
  select('day');
  const soft=x=>x.pow2().negate().exp();
  function surround(ambient,r){
    // A cool return from the opposite wall as a shard turns past the window.
    const strip=soft(r.y.add(r.x.mul(.18)).add(.14).div(.23));
    const bounce=mix(vec3(.075,.066,.16),vec3(.15,.26,.45),moon);
    const glint=smoothstep(.945,1,r.dot(grazing)).pow2();
    return ambient.mul(sky).add(bounce.mul(strip).mul(day.oneMinus()))
      .add(reflectedSun.mul(glint).mul(4.8));
  }
  // Keep the twilight calculations out of both steady day and night.
  const atTwilight=shade=>Fn(()=>{
    const colour=vec3(0).toVar();
    If(twilight.greaterThan(0),()=>{colour.assign(shade());});
    return colour;
  })();
  // The long window shadow belongs to the stone until the stone dissolves.
  const dayShadow=twilight.oneMinus();
  // A window outside the frame. Its sill and one glazing bar cast long
  // shadows that soften away from the opening. Both receivers use the
  // same section of the window, in room coordinates rather than screen UV.
  function windowWash(toward,across,transmission=1){
    const near=smoothstep(-4.4,4.4,toward);
    const pen=near.mul(-.55).add(1.03);
    const edge=t=>smoothstep(pen.negate(),pen,across.sub(t));
    const pane=edge(-1.49).sub(edge(2.32));
    const bar=soft(across.sub(1.09).div(pen.mul(.52))).mul(near.mul(.36).add(.23));
    const reach=toward.add(across.mul(.85)).sub(altitude.mul(6.2));
    const end=smoothstep(-3.48,-2.12,reach);
    const light=pane.mul(bar.oneMinus()).mul(end).mul(transmission).mul(near.mul(.43).add(.57));
    const bounce=soft(across.sub(.38).div(4.15)).mul(near.mul(.52).add(.48));
    const ambient=mix(vec3(.365,.244,.307),vec3(.426,.495,.62),dawn);
    const warmth=mix(vec3(.376,.149,.05),vec3(.326,.196,.107),dawn);
    const sunlit=mix(vec3(.65,.402,.137),vec3(.488,.36,.141),dawn);
    return ambient.add(warmth.mul(bounce)).add(sunlit.mul(light));
  }
  function skyAtTwilight(p,rect,grain,shaft,penumbra){
    // The distant sun has no wall parallax. Express its angular radius in
    // units of the short side, keeping the disc round on portrait screens.
    const width=rect.z,height=rect.w.negate(),span=width.min(height);
    const view=p.xy.sub(rect.xy).div(span);
    const offset=width.mul(.286).add(height.sub(width).max(0).mul(.052)).min(width.mul(.398));
    const x=view.x.mul(side).sub(offset.div(span));
    const y=view.y.add(.112).sub(altitude);
    const r2=x.pow2().add(y.pow2());
    // Filter the lower limb through a shallow layer of atmospheric haze.
    const clear=smoothstep(-.256,-.202,view.y.add(grain.mul(.35)));
    const disc=smoothstep(.016,.024,r2.sqrt()).oneMinus().mul(clear);
    const aureole=r2.mul(-166).exp().mul(.46).add(r2.mul(-14).exp().mul(.42));
    const haze=soft(y.div(.061)).mul(soft(x.div(.63)));
    const upper=mix(vec3(.206,.157,.32),vec3(.24,.48,.73),dawn);
    const middle=mix(vec3(.88,.296,.19),vec3(.99,.667,.596),dawn);
    const lower=mix(vec3(.39,.121,.191),vec3(.77,.71,.83),dawn);
    const sky=mix(middle,upper,smoothstep(-.09,.46,view.y));
    const atmosphere=mix(lower,sky,smoothstep(-.48,-.108,view.y));
    const warm=mix(vec3(1,.622,.153),vec3(.72,.36,.126),dawn);
    const glow=warm.mul(aureole.mul(sunVisible).add(haze.mul(.225))).mul(clear.mul(.62).add(.38));
    const core=mix(vec3(1,.64,.438),vec3(1,1,.96),dawn).mul(disc).mul(sunVisible);
    const rays=shaft.mul(.121).add(penumbra.mul(.058));
    return atmosphere.add(glow).add(core).add(warm.mul(rays)).add(grain.mul(.84));
  }
  function plaster(original,p,beam,dust,grain,rect){
    const low=smoothstep(-3,3,p.y).oneMinus();
    const cross=p.x.mul(.79).add(p.y.mul(.61)).sub(1.16);
    const fall=soft(p.x.add(1.7).div(5.8)).mul(.64).add(.36);
    const shaft=beam.max(0).mul(fall);
    const penumbra=soft(cross.div(2.1)).mul(fall);
    const horizon=atTwilight(()=>{
      const wash=vec3(0).toVar();
      If(outside.lessThan(1),()=>{
        const toward=p.x.mul(side);
        const height=p.y.sub(toward.mul(.28)).add(.74).add(altitude.mul(2.4));
        wash.assign(windowWash(toward,height.mul(2.12)).add(grain.mul(.84)));
      });
      If(outside.greaterThan(0),()=>{
        wash.assign(mix(wash,skyAtTwilight(p,rect,grain,shaft,penumbra),outside));
      });
      return wash;
    });
    const night=mix(vec3(.032,.057,.133),vec3(.010,.016,.055),low)
      .add(vec3(.050,.082,.16).mul(penumbra))
      .add(vec3(.128,.161,.238).mul(shaft)).add(grain.mul(.23));
    // Like the original plaster these values precede material()'s power curve.
    const room=mix(horizon,night,moon).add(lamp.mul(dust).mul(.72));
    return mix(room,original,day);
  }
  function stone(rgb,light,p,relative,lift){
    const lowSun=atTwilight(()=>{
      // Table axes are X and -Z. Each window has its own grazing direction.
      const dx=mix(.82,.71,dawn).mul(side),dy=mix(.572,.704,dawn);
      const across=p.y.mul(dx).sub(p.x.mul(dy)).mul(side).sub(altitude.mul(4.6));
      // Project the fruit's silhouette along the shaft, approximating it
      // with an ellipsoid. Only the direct light is lost in this shadow.
      const along=relative.x.mul(dx).add(relative.y.mul(dy));
      const lateral=relative.y.mul(dx).sub(relative.x.mul(dy));
      const run=altitude.mul(-3.6).add(1.83);
      const depth=along.add(lift.add(.96).mul(run));
      const d2=lateral.pow2().add(depth.pow2().div(run.pow2().add(1)));
      const transmission=smoothstep(.53,1.5,d2).mul(.90).add(.10);
      return windowWash(p.x.mul(side),across,transmission);
    });
    const night=mix(vec3(.105,.144,.24),vec3(.32,.427,.64),light);
    return mix(rgb.mul(mix(lowSun,night,moon)),rgb,day);
  }
  function receivers(room,apple,stick,paint){
    const sideFacing=N.dot(grazing).max(0);
    const nDotL=mix(N.dot(room.sun).max(0),sideFacing,twilight);
    const direct=nDotL.mul(mix(room.light.mul(.56).add(.44),.97,twilight));
    const wrap=N.z.abs().oneMinus().clamp().pow(3).mul(nDotL.sqrt());
    const alignment=N.dot(grazing.add(vec3(0,0,1)).normalize());
    const catchLight=smoothstep(.942,1,alignment).pow(4).mul(.44)
      .add(smoothstep(.9972,1,alignment).pow2().mul(1.52));
    const light=fill.add(key.mul(direct));
    for(const m of new Set([apple.material,stick.material,...paint.candy,...paint.held,...paint.rest,paint.thick])){
      const gloss=m===stick.material ? .21 : m===apple.material ? .46 : .87;
      m.colorNode=m.colorNode.mul(light).add(rim.mul(wrap).mul(gloss))
        .add(reflectedSun.mul(catchLight).mul(gloss*gloss*1.5));
    }
    // At sunset, warm the sugar just inside the silhouette. Follow the
    // window-facing surface and local film depth, without a specular spot.
    const [coat]=paint.candy;
    const evening=twilight.mul(dawn.oneMinus()).mul(outside.oneMinus());
    const edge=smoothstep(.04,.60,sideFacing).mul(smoothstep(.02,.36,N.z.abs()));
    const depth=attribute('filmMM','float').clamp(0,1.18);
    coat.colorNode=coat.colorNode.add(vec3(.105,.034,.004).mul(evening).mul(edge).mul(depth));
  }
  return {select,toggle,update,followFloor,changeRoom,clearPreview(){preview=null;},
    plaster,stone,receivers,surround,sky,lamp,day,dayShadow,
    get opening(){return opening;},
    get phase(){return phase;},get morning(){return !!dawn.value;},
    get choice(){return choice;},get changing(){return since!==null;}};
}
