import {sampleRate,sugarPulse} from './timbre.js';
import {takeBuffer} from './ai-sound.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// Called after a gesture only. The buffers are short and shared. A dense
// landing must not start hundreds of Web Audio nodes on the same frame.
export function sugarMixer(context){
  const cache=new Map(),active=new Set();
  const limit=context.createWaveShaper();
  // Leave individual events linear. Round off the few coincident peaks.
  limit.curve=Float32Array.from({length:2049},(_,i)=>{
    const x=i/1024-1;
    return Math.abs(x)<.65?x:Math.sign(x)*(.65+.24*Math.tanh((Math.abs(x)-.65)/.24));
  });
  limit.connect(context.destination);
  function stop(){
    const now=context.currentTime;
    for(const {source,gain} of active){
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0,now,.0014);
      source.stop(now+.008);
    }
    active.clear();
  }
  function play(e,when){
    // Leave the normal 16 voices available to fragments. At saturation a
    // real tip or fruit impact can take over the quietest fragment's slot.
    if(e.primary&&active.size>=16){
      let quiet;
      for(const v of active)if(v.level<(quiet?.level??Infinity))quiet=v;
      if(!quiet)return;
      quiet.gain.gain.cancelScheduledValues(when);
      quiet.gain.gain.setTargetAtTime(0,when,.001);
      quiet.source.stop(when+.005);
      active.delete(quiet);
    }
    const key=e.take?'ai/'+e.kind+'/'+e.take:e.kind+e.variant;
    if(e.take&&!cache.has(key))cache.set(key,takeBuffer(context,e.kind,e.take));
    if(!cache.has(key)){
      const pcm=sugarPulse(e.kind,e.variant);
      const b=context.createBuffer(1,pcm.length,sampleRate);
      b.copyToChannel(pcm,0);
      cache.set(key,b);
    }
    const source=context.createBufferSource(),gain=context.createGain(),pan=context.createStereoPanner();
    source.buffer=cache.get(key);
    source.playbackRate.value=e.rate;
    gain.gain.value=e.gain;
    pan.pan.value=e.pan;
    const tone=e.cutoff?context.createBiquadFilter():null;
    if(tone){
      tone.type='lowpass';tone.frequency.value=Math.min(e.cutoff,context.sampleRate*.46);
      tone.Q.value=-3;
      source.connect(tone).connect(gain);
    }else source.connect(gain);
    gain.connect(pan).connect(limit);
    const voice={source,gain,level:e.primary||e.kind==='crack'?Infinity:e.gain};
    source.onended=()=>{active.delete(voice);source.disconnect();tone?.disconnect();gain.disconnect();pan.disconnect();};
    active.add(voice);
    source.start(when);
    if(e.tail&&e.tail<source.buffer.duration){
      const release=when+e.tail/e.rate;
      gain.gain.setValueAtTime(e.gain,release-Math.min(.025,e.tail/e.rate*.26));
      gain.gain.linearRampToValueAtTime(0,release);
      source.stop(release);
    }
  }
  return {play,stop,get size(){return active.size;}};
}

// Clocked in seconds of listening time. Stretch the gaps as slow motion
// unfolds. Pitch stays close to the actual sound of brittle candy.
export function voices(send){
  let recent=[];
  return {
    reset(){recent=[];},
    flush(list,now,tempo){
      if(!list.length)return;
      recent=recent.filter(e=>now-e.at<.104);
      // Retain the strongest event in a burst. Widely separated places on
      // the tabletop can each speak even in a nearly simultaneous fall.
      list.sort((a,b)=>b.gain-a.gain);
      const gap={crack:0,peel:.024,pair:.014,land:.009};
      for(const e of list){
        const {kind,at}=e;
        if(!e.primary&&kind!=='crack'&&recent.length>=13)continue;
        const near=recent.filter(r=>r.kind===kind&&Math.abs(at-r.at)<gap[kind]);
        const stereo=kind==='land'&&near.length===1&&Math.abs(near[0].pan-e.pan)>.22;
        if(!e.primary&&near.length&&!stereo)continue;
        const density=recent.reduce((n,r)=>n+Math.exp(-Math.abs(at-r.at)*35),0);
        const v=(Math.imul(e.seed,2654435761)>>>0)/4294967296;
        const rate=clamp((15/Math.max(3,e.mm))**.185*.99*(1.15/Math.max(.35,e.depth))**.115*
          (.91+.18*v)*(.90+.10*clamp(tempo,0,1))*(e.pitch??1),.62,1.42);
        const gain=e.gain*(e.presence??1)*(stereo?.78:1)/Math.sqrt(1+density*(kind==='crack'?.11:.42));
        send({...e,gain,rate,variant:Math.floor(v*8)});
        recent.push({kind,at,pan:e.pan});
      }
    }
  };
}
