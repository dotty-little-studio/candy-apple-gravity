import sugar from './sugar-takes.json' with {type:'json'};
import landing from './landing-takes.json' with {type:'json'};
import accents from './sugar-accents.json' with {type:'json'};
import {selectAttack} from './fracture-sound.js';
const bank={...sugar,...landing};

// The standalone HTML and dev server both include the PCM clips. Load
// each once, without a network request or an async decode after the first tap.
export function takeBuffer(context,kind,take=bank[kind].take){
  const {pcm,channels}=take===bank[kind].take?bank[kind]:accents[kind+'-'+take];
  const bytes=atob(pcm);
  const buffer=context.createBuffer(channels,bytes.length/(2*channels),48000);
  for(let c=0;c<channels;c++){
    const samples=buffer.getChannelData(c);
    for(let i=0,j=c*2;i<samples.length;i++,j+=2*channels){
      const value=bytes.charCodeAt(j)|(bytes.charCodeAt(j+1)<<8);
      samples[i]=((value<<16)>>16)/32768;
    }
  }
  return buffer;
}

// The listening page matched loudness separately for each family. Restore
// their relative balance here, then use the original physical gain and pan.
const trim={crack:2.58,peel:3.56,pair:2.23,land:1.88,skewer:1,apple:1};
export function candyTakes(){
  let landings=[],pileAt=-Infinity,peel,prior={};
  function reset(){landings=[];pileAt=-Infinity;peel=null;prior={};}
  function cluster(e,pieces){
    if(pieces<24||!(e.speed>.08)||e.at-pileAt<=1.24)return false;
    landings=landings.filter(hit=>Math.abs(e.at-hit.at)<.12);
    landings.push(e);
    if(landings.length<4)return false;
    const weight=landings.reduce((sum,x)=>sum+x.gain,0);
    if(weight<=.43)return false;
    // Centre the brief shower on those actual impacts. Its attack leaves
    // space for the weight of the apple and the last few single impacts.
    const power=x=>x.gain*(x.presence??1);
    const energy=landings.reduce((sum,x)=>sum+power(x),0);
    const mean=property=>landings.reduce((sum,x)=>sum+power(x)*x[property],0)/energy;
    const pan=mean('pan'),presence=energy/weight;
    const tone=e.cutoff?{cutoff:Math.round(mean('cutoff')),range:mean('range'),cover:mean('cover'),presence}:{};
    pileAt=e.at;
    return {pan,...tone,gain:Math.min(1.12,.63+weight*.39)*presence,tail:Math.min(.66,.34+pieces*.0036)};
  }
  // Count real contacts before the stereo/voice limits coalesce them.
  // Reserve the fourth qualifying landing itself, never add an extra hit.
  function prepare(list,pieces){
    if(pieces<24||!list.length)return;
    for(const e of list.filter(e=>e.kind==='land').sort((a,b)=>a.tick-b.tick)){
      e.cluster=cluster(e,pieces);
      if(e.cluster)e.primary=true;
    }
  }
  function voice(e,pieces){
    const {kind,at}=e;
    let level=trim[kind],tail,take=bank[kind].take;
    if(e.zone&&(kind==='crack'||kind==='peel')){
      take=selectAttack(e,prior[kind]);
      prior[kind]=take+(prior[kind]??'').slice(0,2);
      // The short attacks have stronger individual peaks than the original
      // sustained takes. Trim them before the stereo limiter.
      if(kind==='crack')level*=take==='B'?.83:take==='A'?.91:1;
      else level*=take==='B'?.81:take==='C'?1.12:1;
    }
    if(kind==='land'){
      // Saved pre-existing comparison logs contain only audible events.
      const pile=e.cluster??cluster(e,pieces);
      if(pile)return {...e,...pile,kind:'pile',take:bank.pile.take,rate:1+.12*(e.rate-1)};
    }
    if(kind==='crack'){
      // Small scores end before the loose crackling grains in the tail.
      tail=e.fracture==='score'?.075:e.gain<.32?.109:e.fracture==='edge'?.17:.32;
    }else if(kind==='peel'){
      // Several chips may separate in succession. Let one curved piece
      // finish its release while retaining the edges of the next pieces.
      if(peel&&Math.abs(at-peel.at)<.09&&e.gain<peel.gain*1.45){level*=.47;tail=.096;}
      else{peel=e;tail=e.mm<10 ? .14 : .28;}
    }else if(kind==='pair'){
      tail=e.ground||e.speed<.08 ? .085 : .154;
      if(!e.ground&&e.speed<.08)level*=.72+.28*e.speed/.08;
    }else if(kind==='land'){
      tail=e.speed<.2 ? .063 : .264;
    }
    if(kind==='land'||(kind==='pair'&&e.ground)){
      const gap=Math.abs(at-pileAt);
      if(gap<.49){
        const space=Math.max(0,(gap-.12)/.37);
        level*=.22+.78*space*space;
        tail=.055+(tail-.055)*space;
      }
    }
    return {...e,take,gain:e.gain*level,tail};
  }
  return {voice,prepare,reset};
}
