// Integrate a smoothstep velocity curve analytically. The simulation is
// sampled in physical seconds. Changing tempo never changes an impulse.
export function handTime(){
  let from=1,to=1,elapsed=0,duration=0,held=false;
  const slow=.06;
  const fraction=t=>duration?Math.min(1,t/duration):1;
  const rate=()=>{
    const f=fraction(elapsed);
    return from+(to-from)*f*f*(3-2*f);
  };
  function integral(t){
    const f=fraction(t);
    return duration*(from*f+(to-from)*f**3*(1-.5*f))+Math.max(0,t-duration)*to;
  }
  function ramp(a,b,d){
    from=a;to=b;duration=d;elapsed=0;
  }
  return {
    start(press=false){
      held=press;
      // Read the crack quickly, then linger while the sheet turns.
      if(press)ramp(.24,slow,.42);
      else ramp(1,1,0);
    },
    hold(){
      if(!held)ramp(rate(),slow,.074);
      held=true;
    },
    release(){
      if(held)ramp(rate(),1,.215);
      held=false;
    },
    advance(dt){
      const begin=integral(elapsed);
      elapsed+=Math.max(0,dt);
      return integral(elapsed)-begin;
    },
    get rate(){return rate();},
    get held(){return held;}
  };
}
