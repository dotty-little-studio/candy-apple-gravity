// Short, dry impulse responses. Only the excitation is noisy. The same bank
// is used in the browser and in the listening tests. No decoded recordings.
export const sampleRate=48000;
const ms=sampleRate/1000;
const salt={crack:2039,peel:4817,pair:7883,land:9119};

export function sugarPulse(kind,variant){
  let state=salt[kind]+(variant+1)*0x4513;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const between=(a,b)=>a+rand()*(b-a);
  const y=new Float32Array(ms*({crack:104,peel:158,pair:118,land:145})[kind]);
  // A fractured sheet has clusters of modes, with no sustained fundamental.
  // Damped recurrences avoid oscillators and per-sample transcendentals.
  function mode(at,hz,tau,level){
    const offset=Math.round(at*ms),end=Math.min(y.length,offset+Math.ceil(tau*ms*6));
    const r=Math.exp(-1/(ms*tau)),w=2*Math.PI*hz/sampleRate;
    const a=2*r*Math.cos(w),b=r*r;
    let u=0,v=Math.sin(w)*level;
    for(let i=offset;i<end;i++){
      y[i]+=v;
      const n=a*v-b*u;
      u=v;v=n;
    }
  }
  function body(at,amp,center,decay,count,spread){
    for(let i=0;i<count;i++){
      const f=center*(1+between(-spread,spread));
      mode(at+rand()*.29,f,decay*between(.62,1.35),amp*between(.55,1.2)*(rand()<.5?-1:1)/Math.sqrt(count));
    }
  }
  function snap(at,amp,decay){
    const start=Math.round(ms*at),end=Math.min(y.length,start+Math.ceil(ms*decay*6));
    const r=Math.exp(-1/(ms*decay));
    let env=amp,prev=0,last=0;
    for(let i=start;i<end;i++){
      const n=rand()*2-1;
      y[i]+=env*(.81*n+.34*prev-.42*last);
      last=prev;prev=n;env*=r;
    }
    body(at,amp*.52,between(5800,8100),decay*1.38,7,.56);
    body(at,amp*.28,between(1650,2850),decay*1.62,5,.48);
  }
  // Short grains from the shearing edge, irregular both in spacing and
  // in contact pressure. No continuous noise bed between gestures.
  function tear(at,duration,level){
    for(let t=.1;t<duration;t+=between(.25,3.8)){
      const env=level*between(.06,.8)*(1-t/duration)**.62;
      const tau=between(.4,2.9);
      body(at+t,env,between(3400,9700),tau,4,.49);
      body(at+t,env*.71,between(490,2150),tau*2.1,3,.4);
    }
  }
  if(kind==='crack'){
    snap(0,1,between(1.55,3.1));
    body(.2,.58,397,5.1,6,.54);
    body(0,.24,1100,3.7,5,.36);
    snap(between(2,5),between(.21,.63),1.1);
    if(rand()<.72)snap(between(8,18),between(.18,.41),1.35);
    tear(1,between(10,29),.23);
  }else if(kind==='peel'){
    // A short sequence of failing bonds, then a detached curved plate.
    const edge=between(2,7);
    snap(0,between(.54,.97),2.1);
    const pull=between(18,65);
    for(let i=0;i<8;i++)snap(rand()**1.4*pull,.08+rand()*.21,between(.55,2));
    snap(edge,1,between(2.6,4.3));
    body(edge,.56,between(335,550),7.5,7,.64);
    body(edge,.44,between(1600,2100),6,7,.57);
    body(edge,.34,between(3300,4700),7,8,.36);
    snap(edge+between(9,23),between(.41,.79),2.1);
    if(rand()<.75)snap(edge+between(25,47),between(.18,.38),1.4);
    tear(0,pull,between(.35,.68));
    tear(edge+8,pull,between(.23,.48));
  }else if(kind==='pair'){
    snap(0,.91,1.9);
    for(const f of [between(2450,4100),between(4300,6500)]){
      body(0,.54,f,between(3.4,7.8),5,.32);
      body(0,.35,f*1.86,3.9,5,.27);
    }
    body(0,.53,between(1250,2200),5.6,5,.53);
    body(.15,.33,between(600,960),6.3,4,.42);
    tear(0,13,.19);
  }else if(kind==='land'){
    snap(0,.85,2);
    body(.35,.82,376,12.8,7,.64);
    body(.14,.51,1090,8.3,7,.47);
    body(0,.48,between(2450,3150),7.8,7,.54);
    body(0,.47,between(4500,6200),5.3,5,.34);
    // Edge and face contacting the tabletop within a single impact.
    snap(between(1,5),between(.22,.67),1.5);
    tear(2,between(12,21),.28);
  }
  // Subtle, irregular early reflections baked into each response.
  for(let j=0;j<6;j++){
    const delay=Math.round(ms*between(5+j*4,9+j*6)),scale=.132/(1+j*.32);
    let last=0;
    for(let i=delay;i<y.length;i++){
      last+=.63*(y[i-delay]-last);
      y[i]+=last*scale;
    }
  }
  // A small diffuse return after the direct pulse. Short all-pass
  // sections scatter the tail, without a persistent sound between hits.
  const room=y.slice();
  for(const delay of [157,269,389,547,773,1109]){
    const g=.56;
    for(let i=room.length-1;i>=delay;i--)room[i]=room[i-delay]-g*room[i];
    for(let i=0;i<delay;i++)room[i]*=-g;
    for(let i=delay;i<room.length;i++)room[i]+=g*room[i-delay];
  }
  let dc=0,peak=0,air=0;
  for(let i=0;i<y.length;i++){
    air+=.52*(room[i]-air);
    y[i]+=air*(kind==='land'?.34:.29);
    dc+=.012*(y[i]-dc);
    y[i]=(y[i]-dc)*Math.min(1,i/4,(y.length-1-i)/ms);
    peak=Math.max(peak,Math.abs(y[i]));
  }
  for(let i=0;i<y.length;i++)y[i]/=peak;
  return y;
}
